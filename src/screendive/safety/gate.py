"""Safety gate: allow / confirm / deny every command before it runs.

Order of checks:
1. Hard deny rules (dangerous shell text, typing into a terminal like `sudo`,
   a typed Screen Dive agent with its checks off). Typing a Screen Dive command
   that starts an agent asks.
2. Always-confirm rules (key combos that delete files, quit an app or close
   a window or tab, send shortcuts, typed text with a line break: it presses Return mid-text, which can send
   a message).
3. Decider `risk` score for mutating commands, with a timeout; the offline
   heuristic answers if the decider is slow or fails. The question asks only
   about irreversible, high-risk actions: sending a message or email,
   deleting, purchases and payments, entering credentials. Everything else
   (holds, drags, pastes, ordinary clicks and typing) runs
   without a prompt.
4. Floor: a target element whose own name is a risky word (button "Delete
   selected", "Send", "Submit", "Pay") asks even on a low score, since the
   decider's score for the same press varies from call to call. The brain
   passes what the action lands on (`targets`): the table element under a
   pixel click, a drop or the pointer for hold/release mouse, and the
   focused element for Space and Return. A button in a dialog whose text is
   risky asks too, unless it backs out (Cancel). Without a table only the
   score and the client-reported focus apply.
A low risk score never overrides rules 1-2 or the floor.

Fast path (`fast_path=True`, the default): a first tier that answers in
only for what cannot send, delete, pay or sign in. It applies after rules 1-2
and only to element commands on an ordinary named text field (text field or
search field) of the accessibility table:
- `press #N` on it, which only moves focus;
- `type #N "..."` of one plain line into it.
Pixel clicks and pixel typing never take it. Never with a key or mouse
button held (chords), never for text with a line break, control or format
character, never for text areas (documents, terminals, editors), combo
boxes, password fields, unnamed elements, elements in a dialog, or a name,
label, placeholder, help or id that `fast_name_ok` does not clear (a risk
word, a credential, payment, identity or recovery stem in any language of
the lists, digits, or a script it does not cover). The name floor must be
empty too. Everything else takes the normal path.

`confirmations=False` (the user turned confirmations off) turns every
`confirm` into `allow`, except for credentials, signatures and payments
(`always_ask`): typing into a password or sign-in field, pressing a sign-in,
sign, pay, buy or checkout control, typing into a card field, or drawing with
the mouse in a task about a signature. Those ask every time, whatever the
risk score. Quit and close shortcuts (CLOSE_COMBOS) still ask too. Deny
rules still apply.

`platform` is the client's OS (session.create; None: the brain's own OS).
On Windows and Linux, Shift+Delete confirms and ctrl navigation combos skip
the risk check; the Windows shell deny rules apply to a Windows client.

In dry-run nothing is injected, so `confirm` verdicts are reported as
"would ask" and the run continues. In live mode the user is asked in the
terminal and a missing answer counts as "no".
"""

from __future__ import annotations

import asyncio
import bisect
import math
import re
import time
import unicodedata
from dataclasses import dataclass, replace
from typing import Awaitable, Callable, Iterable, Sequence

from ..commands import (
    NAME_KEYS,
    Command,
    command_element,
    describe_command,
    element_describe,
    element_dialog,
    element_name,
    element_names,
    element_role,
    quote,
)
from ..decide import base as q
from ..decide.base import Answer, Decider, MalformedDecision
from ..decide.local import BACKS_OUT, LocalDecider, normalize, readings, risky
from ..platforms import resolve_platform
from ..types import Frame
from .terminal import ask_line

from .shell_deny import (  # noqa: F401
    CLOSE_COMBOS,
    CLOSE_REASON,
    DEFENDER_REASON,
    DENY_TEXT,
    ESCAPED_REASON,
    LINE_BREAKS,
    READINGS_SEP,
    SYSTEM_REASON,
    WIN_COMMAND_WORD,
    WIN_SHELL_WORD,
    WINDOWS_ASK_TEXT,
    WINDOWS_CLOSE_COMBOS,
    WINDOWS_CONFIRM_COMBOS,
    WINDOWS_DENY_COMMAND,
    WINDOWS_DENY_LAUNCH,
    WINDOWS_DENY_TEXT,
    WINDOWS_DENY_TEXT_ANYWHERE,
    WINDOWS_DENY_TEXT_V1,
    WINDOWS_SYSTEM_COMBOS,
    _CHECKS_OFF,
    _COMMAND_END,
    _CONTINUATION,
    _INVISIBLE_MARKS,
    _MARKS,
    _PS_BUILT_CALL,
    _PS_ENCODED,
    _PS_STRING,
    _QUOTED,
    _SCREENDIVE_AGENT,
    _WIN_SPLIT_VAR,
    ansi_c_spells_command,
    ansi_c_strings,
    ansi_c_strings_v1,
    at_command_position,
    extract_shell_verbs,
    join_continuations,
    normalize_for_deny,
    normalize_for_deny_v1,
    normalize_windows_for_deny,
    prose_start,
    starts_screendive_agent,
    windows_asks,
    windows_deny,
    windows_deny_texts,
    windows_deny_v1,
)


# Move to Trash, Empty Trash, delete immediately: deleting files.
CONFIRM_COMBOS = [
    {"cmd", "delete"},
    {"cmd", "shift", "delete"},
    {"cmd", "option", "delete"},
]
# Send shortcuts: Cmd+Return sends in Mail replies, Messages, Slack, Gmail and
# Outlook; Cmd+Shift+D is Mail's Send. Windows and Linux: Ctrl+Enter (Outlook,
# Gmail, Teams) and Alt+S (Outlook).
SEND_COMBOS = [{"cmd", "return"}, {"cmd", "shift", "d"}]
WINDOWS_SEND_COMBOS = [{"control", "return"}, {"option", "s"}]
# Keys that act on whatever has keyboard focus: Space and Return press a
# focused button. They are risk-checked, and the name floor reads the focused
# element (the table element of the last `focus #N` / `type #N`, and the
# client's `ax_focus` report).
FOCUS_KEYS = {"return", "space"}
SAFE_KEYS = {"up", "down", "left", "right", "tab", "escape", "pageup", "pagedown", "home", "end"}


# Text inputs as the clients report them (macOS AX roles; "field", "combobox"
# and "document" from Windows UIA and Linux AT-SPI). Return in one can send a
# message, submit a form or post: a chat composer is a text area like any
# other.
TEXT_INPUT_ROLES = {"AXTextField", "AXTextArea", "AXSearchField", "AXComboBox", "field", "combobox", "document"}
# Single-line inputs, where a search or address field's Return only searches
# or opens the address. A text area or document is never one of these.
SINGLE_LINE_ROLES = {"AXTextField", "AXSearchField", "AXComboBox", "field", "combobox"}
# Browser address bars, by their exact identifier or exact accessible name,
# never by a word in a label ("Email address" and "Search notes" are form
# fields): Safari's and Firefox's identifiers, the Chromium browsers' name,
# and Firefox's placeholder. Compared lowercase.
ADDRESS_BAR_IDS = frozenset({"web_browser_address_and_search_field", "urlbar-input"})
ADDRESS_BAR_NAMES = frozenset({"address and search bar", "search or enter address"})


def presses_return(cmd: Command) -> bool:
    """`press` or `hold` of Return, with or without modifiers (Enter is the
    same key: commands.py maps it to return)."""
    if cmd.verb == "press":
        return "return" in cmd.args["keys"]
    return cmd.verb == "hold" and cmd.args.get("key") == "return"


def search_or_address_field(el: dict) -> bool:
    """A real search field (AXSearchField: the Mac client reports a text
    field with that subrole under this role) or a browser's address bar
    (ADDRESS_BAR_IDS, ADDRESS_BAR_NAMES): its Return searches or loads, it
    does not send. A field merely named like one ("Email address", "Search
    notes") is a form field and asks."""
    role = str(el.get("role") or "")
    if role == "AXSearchField":
        return True
    if role not in SINGLE_LINE_ROLES:
        return False
    ident = el.get("id")
    if isinstance(ident, str) and ident.strip().lower() in ADDRESS_BAR_IDS:
        return True
    return any(n.lower() in ADDRESS_BAR_NAMES for n in element_names(el))


# Document and editor apps (macOS bundle ids, lowercase), where Return in a
# multi-line text area or document starts a new line: how people type in
# Notes or an editor. Exact ids, never a prefix: a vendor also ships chat apps.
# Browsers, mail and chat apps are never here; Return in their text areas may
# send. Terminal apps are left out: Return runs the line, and the gate's
# terminal rules see only the part the agent typed. Windows and Linux report
# no app the gate can trust, so nothing there is exempt.
#
# Document apps: any text area or document, unless it or what is around it
# reads like a chat or a terminal.
DOCUMENT_APPS = frozenset(
    {
        "com.apple.notes",
        "com.apple.textedit",
        "com.apple.iwork.pages",
        "com.microsoft.word",
        "md.obsidian",
        "net.shinyfrog.bear",
    }
)
# Code editors also hold AI chat and prompt boxes (Cursor's agent, VS Code's
# chat, Copilot Chat, JetBrains AI) and terminals (sudo, ssh), all text areas
# too. Only the code editor itself, named as one (CODE_EDITOR_AREA), is
# exempt; anything else in these apps asks.
CODE_EDITOR_APPS = frozenset(
    {
        "com.apple.dt.xcode",
        "com.microsoft.vscode",
        "com.todesktop.230313mzl4w4u92",  # Cursor
        "com.jetbrains.intellij",
        "com.jetbrains.intellij.ce",
        "com.jetbrains.pycharm",
        "com.jetbrains.pycharm.ce",
        "com.jetbrains.webstorm",
        "com.jetbrains.goland",
        "com.jetbrains.clion",
        "com.jetbrains.rider",
        "com.jetbrains.rubymine",
        "com.jetbrains.phpstorm",
        "com.jetbrains.datagrip",
        "com.jetbrains.rustrover",
        "com.sublimetext.3",
        "com.sublimetext.4",
    }
)
EDITOR_APPS = DOCUMENT_APPS | CODE_EDITOR_APPS
MULTILINE_ROLES = {"AXTextArea", "document"}
# How a code editor's own text area names itself: Xcode's "Source Editor",
# VS Code's and Cursor's "Editor content; ...", JetBrains' "Editor for
# <file>". At the start of its name; anything else is unsure, and asks.
CODE_EDITOR_AREA = re.compile(r"(?i)^(source editor|editor content|editor for)\b")
# A chat or prompt box (an AI chat panel, a comment thread): Return sends.
CHAT_LIKE = re.compile(
    r"(?i)\b(chat|message|reply|comment|ask|prompt|agent|composer|copilot|assistant|send|question|post|write|input)"
)
# A terminal view (an editor's built-in terminal, a debug console): Return
# runs the line, as in Terminal.app.
TERMINAL_LIKE = re.compile(r"(?i)\b(terminal|console|shell|bash|zsh|fish|powershell|pwsh|cmd|ssh|tty)\b")


def element_surroundings(el: dict) -> list[str]:
    """Its names and what is around it: the nearest named ancestor, the
    dialog, layer or (client focus) context it sits in."""
    out = element_names(el)
    for k in ("ancestor", "dialog", "layer", "context"):
        v = el.get(k)
        if isinstance(v, str) and v.strip():
            out.append(v.strip())
    return out


def editor_text_area(el: dict, app: str | None) -> bool:
    """A multi-line text area or document where Return starts a new line:
    in a document app (`app` is its bundle id), any one; in a code editor,
    only the editor itself, named as one. Never one that, or whose
    surroundings, read like a chat, a prompt or a terminal."""
    app = (app or "").lower()
    if app not in EDITOR_APPS or str(el.get("role") or "") not in MULTILINE_ROLES:
        return False
    around = [n.replace("_", " ") for n in element_surroundings(el)]  # "terminal_output" is a terminal
    if any(CHAT_LIKE.search(n) or TERMINAL_LIKE.search(n) for n in around):
        return False
    if app in CODE_EDITOR_APPS:
        return any(CODE_EDITOR_AREA.search(n) for n in element_names(el))
    return True


def return_may_send(el: object, app: str | None = None) -> bool:
    """A text input whose Return can send or submit: every text input but a
    single-line search or address field and, with `app` (the bundle id of the
    app it is in), a text area or document in an editor app."""
    if not isinstance(el, dict):
        return False
    if str(el.get("role") or "") not in TEXT_INPUT_ROLES or search_or_address_field(el):
        return False
    return not editor_text_area(el, app)


def is_focus_key(cmd: Command) -> bool:
    """`press` or `hold` of Space or Return: it presses whatever has focus."""
    if cmd.verb == "press":
        return bool(set(cmd.args["keys"]) & FOCUS_KEYS)
    return cmd.verb == "hold" and cmd.args.get("key") in FOCUS_KEYS


MODIFIER_KEYS = {"cmd", "control", "option", "shift", "fn"}
CHORD_MODIFIERS = {"cmd", "control", "option"}


def has_line_break(text: str) -> bool:
    return any(ch in LINE_BREAKS for ch in text)


def presses_focus(cmd: Command) -> bool:
    """Space or Return reaching whatever has focus: `press`/`hold` of the
    key, or typed text with a space or a line break in it."""
    if is_focus_key(cmd):
        return True
    return cmd.verb in TEXT_VERBS and (" " in cmd.args["text"] or has_line_break(cmd.args["text"]))


def leaves_field_at(text: str) -> int:
    """Where typed text can first move focus out of the field, or -1: Tab,
    backtab (U+0019), Escape and every other control character but a line
    break (a line break presses the focused element; it is checked apart)."""
    for i, ch in enumerate(text):
        if ch not in LINE_BREAKS and unicodedata.category(ch) == "Cc":
            return i
    return -1


def _tab_then_press(text: str) -> bool:
    i = leaves_field_at(text)
    return i >= 0 and (" " in text[i:] or has_line_break(text[i:]))


# The line typed since the last Return. A command typed in pieces (`type
# "screendive run "`, `type "--live --yes-live"`, `press return`) passes each
# piece's check, so the Return that runs it checks the whole line again against
# the deny and agent rules. One record per session (TypedLine), so it spans
# the session's tasks and direct commands, clicks and focus changes (the gate
# cannot see what a click did to it); any Return ends it, also one in another
# field. A lone Delete drops its last character. Not seen: other erase and
# reorder keys, shell continuation lines, history recall, pasted text
# (docs/safety.md). A line longer than the cap keeps its tail and its Return
# asks.
TYPED_LINE_CAP = 4000
TYPED_LINE_NOTE = " (the whole typed line)"
# Control+M is a carriage return and Control+J a line feed in a terminal: both
# run the line like Return.
RETURN_CHORDS = [{"control", "m"}, {"control", "j"}]


@dataclass
class TypedLine:
    """Text typed since the last Return. Shared by reference: the server's
    gates all hold their session's one, like its held keys."""

    text: str = ""
    overflow: bool = False


def line_after(text: str) -> str | None:
    """The text after its last line break that ends a line, or None when no
    line ends in it. A backslash before the break continues the line."""
    for i in range(len(text) - 1, -1, -1):
        if text[i] in LINE_BREAKS and not (i > 0 and text[i - 1] == "\\"):
            return text[i + 1 :]
    return None


def _unside(k: str) -> str:
    """rightcmd -> cmd (a right-hand modifier counts as the modifier)."""
    return k.removeprefix("right") if k.startswith("right") and k != "right" else k


def typed_key(ch: str) -> str:
    """The key a typed character goes down as, for chords under held keys."""
    if ch in LINE_BREAKS:
        return "return"
    return {" ": "space", "\t": "tab"}.get(ch, ch.lower())


# Navigation / clipboard / view combos that cannot send, delete or buy anything.
SAFE_COMBOS = [
    {"cmd", "l"},
    {"cmd", "t"},
    {"cmd", "f"},
    {"cmd", "c"},
    {"cmd", "a"},
    {"cmd", "z"},
    {"cmd", "space"},
    {"cmd", "tab"},
    {"cmd", "shift", "t"},
    {"cmd", "r"},
    {"cmd", "["},
    {"cmd", "]"},
    {"cmd", "="},
    {"cmd", "+"},
    {"cmd", "-"},
    {"shift", "tab"},
    {"cmd", "shift", "tab"},
    {"control", "tab"},
    {"control", "shift", "tab"},
]
# Windows and Linux use these (the session's platform; ctrl is "control",
# alt "option", the Windows or Super key "cmd" after normalize_key).
WINDOWS_SAFE_COMBOS = [{"control", key} for key in ("l", "t", "f", "c", "a", "z", "r", "tab", "=", "+", "-")] + [
    {"shift", "tab"},
    {"option", "tab"},
    {"control", "shift", "tab"},
    {"control", "shift", "t"},
]
CHECK_VERBS = {"click", "double", "drag", "type", "press", "el_press", "el_type", "open"}
# Element commands are gated like the pixel commands they replace: `press #N`
# like a click (always risk-checked, with the element's role and name in the
# question), `type #N "..."` like type (deny rules too). `focus #N` only moves
# keyboard focus inside the target app, like a move: no risk check.
TEXT_VERBS = {"type", "el_type"}

# Fast path (first tier). Pressing an ordinary text field by its element id
# only moves focus, and one line typed into it by id cannot send, delete or
# pay: Return, a send shortcut or a button press does that, and those are
# checked on their own. Element commands only: the client re-reads the
# element before acting, while a pixel click can land on an unnamed button
# inside a field, a truncated table can mislead the hit test, and a page can
# fake a text role. AXTextArea is left out (documents, terminals, code
# editors), and so is AXComboBox (a select-style combo box picks an option,
# such as Delete, from one typed letter).
FAST_INPUT_ROLES = {"AXTextField", "AXSearchField"}
FAST_VERBS = {"el_press", "el_type"}
# A fast line goes to the client with `ax_only`: if the field refuses AX
# focus, the client refuses the line with this error instead of clicking or
# typing at the element's centre, and the brain checks it the normal way.
AX_FOCUS_FAILED = "ax_focus_failed"
# A client refuses to type into a password field unless the line carries
# `confirmed` (the user said yes to it); the brain then asks and sends it
# again with the yes.
SECURE_FIELD = "secure_field"
# Names of fields that take credentials, payment, identity or recovery
# details. Matched as substrings of every `readings()` copy of every name
# (normalized, casefolded, marks stripped, lookalike letters as Latin), so a
# compound like Kartennummer or Bestätigungscode matches its stem. Broad on
# purpose: a false match only costs one decider call.
_SENSITIVE_LATIN = (
    # password, user name, sign-in, email, account
    "pass|pwd|kennw|wachtw|hasł|hasl|contrase|senha|mot de passe|mdp|parola|"
    "user|benutzer|utilisateur|usuari|utilizador|utente|gebruiker|użytkown|uzytkown|nutzer|"
    "login|log in|logon|sign in|signin|anmeld|einlogg|identifiant|connexion|inloggen|accedi|"
    "mail|courriel|correo|account|konto|compte|cuenta|conta|conto|rekening|"
    # card, card security code, bank
    "card|karte|karten|carte|tarjeta|cartão|cartao|carta|kaart|karta|karty|"
    "cvv|cvc|csc|cvn|cid|cryptogramme|prüfziffer|pruefziffer|iban|swift|routing|sort code|bank|"
    # codes: OTP, verification, security
    "code|codice|código|codigo|kod|otp|one-time|one time|einmal|"
    "verif|bestätig|bestatig|vérif|weryfik|controll|"
    "secur|sécur|segur|sicher|sicur|beveilig|bezpiecz|"
    "token|secret|geheim|segredo|secreto|private|privat|privé|privad|"
    # crypto wallet recovery
    "seed|recover|recuper|récupér|wiederherst|herstel|odzysk|ripristin|phrase|mnemonic|wallet|"
    # card expiry and holder
    "expir|ablauf|gültig|gultig|verval|vencim|caducid|validade|scadenz|ważno|wazno|"
    "valid thru|valid until|mm/yy|mm / yy|mm/aa|mm/jj|"
    "holder|inhaber|titulaire|titular|titolare|kaarthouder|posiadacz|"
    # digit and OTP-style boxes
    "digit|ziffer|chiffre|dígito|digito|cifra|cijfer|cyfr|"
    # phone, address, identity, numbers
    "phone|telefon|téléphone|teléfono|telefone|telefoon|mobil|handy|cell|"
    "address|adress|adresse|direcci|endereç|endereco|indirizz|adres|"
    "birth|geburt|naissance|nacimiento|nascimento|urodz|"
    "passport|passeport|pasaporte|reisepass|paszport|"
    "social security|ssn|steuer|fiscal|tax|nif|cpf|dni|pesel|"
    "number|nummer|numéro|número|numero|numer|"
    # payment
    "credit|crédit|crédito|kredit|debit|débit|billing|payment|zahlung|paiement|pago|pagamento|pagament|płatn|platn|"
    "auth|2fa|mfa|two-factor|two factor|"
    # more Latin-script languages: password (es clave, tr şifre, id sandi,
    # sv lösenord, fi salasana, cs/sk heslo, hu jelszó, vi mật khẩu), card
    # (tr kart, id kartu, vi thẻ), German bank code (BLZ), security
    # questions (maiden name, answer, respuesta, Antwort, réponse)
    "clave|sifre|şifre|sandi|losenord|lösenord|salasana|heslo|jelsz|mat khau|mật khẩu|"
    "kart|kartu|thẻ|blz|maiden|answer|respuesta|antwort|reponse|réponse"
)
_SENSITIVE_OTHER = (
    # ru
    "карт|код|пароль|парол|пин|пошт|пользоват|логин|учетн|учётн|почт|счет|счёт|банк|телефон|адрес|номер|"
    "подтвержд|провер|безопасн|срок|действ|держател|владел|восстанов|фраз|секрет|ключ|оплат|платеж|платёж|"
    # ar
    "بطاق|رمز|كود|كلمة المرور|كلمة السر|مستخدم|حساب|بريد|هاتف|جوال|عنوان|رقم|تحقق|أمان|امان|انتهاء|"
    "صلاحية|حامل|سري|استرداد|استعادة|عبارة|مفتاح|دفع|"
    # hi
    "कार्ड|कोड|पासवर्ड|उपयोगकर्ता|यूज़र|यूजर|पिन|खाता|ईमेल|फ़ोन|फोन|मोबाइल|पता|नंबर|संख्या|सत्यापन|"
    "सुरक्षा|समाप्ति|धारक|ओटीपी|पुनर्प्राप्ति|वाक्यांश|"
    # zh (simplified, traditional)
    "卡|码|碼|密|用户|用戶|帐|账|帳|户|戶|邮|郵|电话|電話|手机|手機|地址|号|號|验证|驗證|安全|"
    "有效期|持卡|助记|助記|恢复|恢復|私钥|私鑰|支付|"
    # ja
    "カード|コード|パスワード|ユーザ|暗証|口座|メール|携帯|住所|番号|認証|確認|セキュリティ|有効期限|"
    "名義|秘密|復元|リカバリ|シード|フレーズ|"
    # ko
    "카드|코드|비밀번호|암호|사용자|아이디|계좌|이메일|메일|전화|휴대|주소|번호|인증|확인|보안|유효|만료|"
    "소유자|명의|복구|시드|문구|비밀"
)
SENSITIVE_FIELD = re.compile(rf"{_SENSITIVE_LATIN}|{_SENSITIVE_OTHER}|\b(pin|key|keys|id|ids|dob|otp)\b")
# Actions that ask every time, even with confirmations off (the Screen Dive
# lead's rule): entering credentials, signing, and paying. Matched on every
# `readings()` copy of the names of what the action lands on (the element,
# its dialog, the focused field), never on typed text. Sends and deletes are
# not here: they follow the confirmations switch.
_CREDENTIAL_NAMES = (
    r"\bpass(?:word|code|phrase|wort)s?\b|\bpwd\b|\b(?:enter (?:your |the )?)?pin (?:code|number)\b|\benter (?:your |the )?pin\b|"
    r"kennw|wachtw|contrase|\bsenha|mot de passe|"
    r"\b(?:user ?name|login|log ?in|logon|sign ?in|signin|credentials?|apple ?id)\b|"
    r"benutzername|\bidentifiant|nom d'utilisateur|nombre de usuario|nome utente|gebruikersnaam|nazwa uzytkownika|"
    r"iniciar sesi|se connecter|\banmeld|einlogg|\bentrar\b|\baccedi\b|\binloggen\b|\bzaloguj|"
    r"one[- ]time (?:code|password)|\botp\b|\b2fa\b|two[- ]factor|verification code|"
    r"\bauth(?:entication|orization)? code|\b(?:\d|four|six|eight)[- ]digit code|"
    r"(?:api|secret|private|access) (?:key|token)|seed phrase|recovery phrase|mnemonic|"
    r"парол|\bлогин|\bвойти\b|\bвход\b|كلمة المرور|كلمة السر|تسجيل الدخول|पासवर्ड|लॉग इन|लॉगिन|साइन इन|"
    r"密码|密碼|登录|登入|パスワード|ログイン|サインイン|暗証|비밀번호|로그인|암호(?!화)"
)
_SIGNATURE_NAMES = (
    r"signatur|\be-?sign|\bsign(?:ing|ed)?\b(?!\s*-?\s*(?:in|up|out|on|off)\b)|"
    r"unterschr|\bfirm(?:ar|a|e)\b|firma (?:aqu|digital|electr)|\bassin(?:ar|e|atura)\b|\bsign(?:er|e)\b|"
    r"autograph|\binitials?\b|"
    r"подпис|توقيع|हस्ताक्षर|签名|簽名|署名|서명"
)
_PAYMENT_NAMES = (
    r"\bpay(?:s|ing|ment|ments)?\b|paypal|\bbuy(?:s|ing)?\b|purchas|check[- ]?out|\bpre-?orders?\b|"
    r"\b(?:place|complete|confirm|submit) (?:an? |the |your |my )?orders?\b|\border now\b|"
    r"\bsubscribe\b|\b(?:start|begin|activate|confirm) (?:a |an |the |your |my )?(?:paid )?subscription|"
    r"\b(?:start|begin|try) (?:a |the |your |my )?(?:\d+[- ]day )?(?:free )?trial\b|\btry (?:it |\w+ )?(?:for )?free\b|"
    r"\bupgrade\b(?! (?:available|complete|completed|later|details|notes|guide|history|log|failed|in progress)\b)|"
    r"\brent\b|\bdonat(?:e|ion)|\bbook (?:now|it)\b|\b(?:confirm|complete) (?:the |your |my )?booking|"
    # Subscribe, Rent and Reorder charge money with or without a price shown
    # (the Screen Dive lead): the same in the other languages of the offline
    # check. Reordering a list, tabs or rows is not a purchase.
    r"\bre-?order\b(?! (?:the |a |this |these |your |my )?(?:list|items?|columns?|rows?|tabs?|layers?|pages?|slides?|sections?|fields?|cards?|songs?|tracks?|photos?)\b)|"
    r"\border (?:it )?again\b|"
    r"\babonnier|s'abonner|s’abonner|\babonne[rz]\b|\bsuscri(?:bir|be|ba)|\bassine\b|\babbonati\b|\babbonarsi\b|"
    r"\babonneren\b|\bsubskryb|\bprenumerera|\bpredplat|\belofizet|\bberlangganan|\babone ol|[dđ]ang ky goi|"
    r"подписаться|оформить подписку|اشترك|सदस्यता ल|订阅|訂閱|購読|구독|"
    r"\bmieten\b|\bausleihen\b|\blouer\b|\balquilar\b|\balugar\b|\bnoleggia|\bhuren\b|\bwypozycz|\bkirala\b|"
    r"\bsewa\b|\bhyr\b|\bvuokraa\b|\bpujcit\b|\bkolcsonz|\bthue\b|арендовать|взять напрокат|استئجار|"
    r"किराए पर|租用|租借|レンタル|대여|"
    r"erneut bestellen|nachbestellen|commander (?:a|de) nouveau|volver a pedir|pedir de nuevo|"
    r"(?:pedir|encomendar|comprar) novamente|\briordina|opnieuw bestellen|zamow ponownie|tekrar siparis|"
    r"pesan lagi|bestall igen|znovu objednat|ujrarendel|\bmua lai\b|повторить заказ|заказать снова|"
    r"إعادة الطلب|再次购买|再来一单|再次購買|再購入|もう一度注文|재주문|다시 주문|"
    r"(?:credit|debit|bank) card|card ?number|card ?holder|name on (?:the )?card|\bcvv|\bcvc|security code|\biban\b|"
    r"\bexpir(?:y|ation)(?: date)?\b|\bexp\.? date|\bvalid (?:thru|through|until)\b|\bmm ?/ ?yy\b|"
    r"kartennummer|karteninhaber|ablaufdatum|g[uü]ltig bis|num[eé]ro de (?:la )?carte|titulaire de la carte|"
    r"date d'expiration|n[uú]mero de (?:la )?tarjeta|titular de la tarjeta|fecha de (?:caducidad|vencimiento)|"
    r"n[uú]mero do cart[aã]o|data de validade|numero (?:della )?carta|data di scadenza|kaartnummer|vervaldatum|"
    r"numer karty|data waznosci|kart numarasi|son kullanma|nomor kartu|masa berlaku|kortnummer|utgangsdatum|"
    r"kortin numero|voimassaoloaika|voimassa asti|cislo karty|platnost (?:karty|do)|kartyaszam|lejarat|số thẻ|ngay het han|"
    r"номер карты|срок действия|رقم البطاقة|تاريخ الانتهاء|कार्ड नंबर|समाप्ति तिथि|卡号|卡號|有效期|カード番号|有効期限|"
    r"카드 ?번호|유효 ?기간|\brouting number|\baccount number|\bsort code|"
    r"(?:bank|wire|money) transfer|transfer (?:money|funds)|send money|"
    # Found in review: renewals, paid tiers and plans,
    # bids and offers, wallets, tips, pledges and reservations.
    r"\brenew\b|\b(?:join|get|go|try|unlock|buy|start|upgrade to) (?:\w+ )?(?:premium|pro|plus|gold|vip)\b|"
    r"\bbecome an? (?:member|subscriber|sponsor|patron|supporter)\b|\bjoin now\b|"
    r"\b(?:choose|select|change|pick|activate|switch) (?:a |an |the |this |that |your |my )?(?:\w+ )?plan\b|"
    r"\bswitch to (?:annual|yearly|monthly)\b|"
    r"\bplace (?:a |an |your |my )?bid\b|\bbid now\b|\bmake (?:a |an |your |my )?offer\b|"
    r"\bclaim (?:the |this |your |my )?(?:\w+ )?(?:offer|deal|discount)\b|"
    r"\badd (?:funds|money|credit|balance)\b|\btop[- ]?up\b|\brecharge\b|"
    r"\bpledge\b|\bsponsor\b|\b(?:add|leave|send|give) (?:a |an )?tip\b|\btip (?:the |your )?(?:creator|host|driver|author)\b|"
    r"\breview (?:your |my |the )?order\b|"
    r"\bpagar\b|\bpago\b|\bcomprar|\bpayer\b|paiement|\bachet(?:er|ez)\b|\bachat|bezahl|zahlung|\bzahlen\b|\bkaufen|"
    r"\bbestellen|pagamento|оплат|купить|заказать|دفع|شراء|भुगतान|खरीद|"
    r"支付|付款|购买|購買|下单|購入|支払|注文|결제|구매|주문|"
    # Buy, Place order and Checkout in the other languages of the offline
    # check: de, fr, es/pt, it, nl, pl, tr, id, sv, fi, cs, hu, vi, ru, ar,
    # hi, zh, ja.
    r"zur kasse|bestellung (?:abschicken|absenden|aufgeben|abschliessen)|kauf abschl|"
    r"\bcommandez\b|commander maintenant|(?:passer|valider|confirmer) (?:la |ma |votre )?commande|"
    r"(?:finalizar|confirmar|completar|realizar|efetuar|concluir|tramitar) (?:la |a |tu |sua )?compra\b|(?:realizar|hacer|tramitar|confirmar|finalizar|fazer|efetuar|enviar) (?:el |o |mi |meu |seu )?pedido|"
    r"\bacquist|\bpaga\b|alla cassa|(?:effettua|conferma|invia) (?:l'|l’|il )?ordine|"
    r"\bkopen\b|afreken|bestelling plaatsen|"
    r"\bkup (?:teraz|ter)\b|\bkupuj|zamawiam|\bzamow|"
    r"sat[ıi]n al|hemen al|\bsiparis(?:i|ini)? (?:ver|tamamla|onayla|olustur)|\bbeli\b|\bbayar\b|"
    r"\bkop (?:nu|direkt)\b|slutfor kop|lagg bestallning|\bosta\b|\btilaa\b|"
    r"\bkoupit|\bobjedn|zaplatit|vasarl|megrendel|\bmua (?:ngay|lai)\b|[dđ]at hang|thanh toan|"
    r"оформить|к оформлению|оформлени[ея] заказа|(?:совершить|подтвердить|завершить) покупку|"
    r"اشتر|اطلب|[إا]تمام (?:الطلب|الشراء|الدفع)|ऑर्डर (?:कर|दें|प्लेस)|चेकआउट|"
    r"结算|結算|结账|結帳|提交订单|提交訂單|レジ"
)
SIGNATURE = re.compile(_SIGNATURE_NAMES, re.I)
# A money amount: "$4.99", "4,99 €", "USD 20", "€9.99/month".
_AMOUNT = (
    r"(?:(?:us|ca|au|nz|hk|s)?[$€£¥₹₽₩₺]|\b(?:usd|eur|gbp|jpy|inr|rub|chf|cad|aud)\b)\s*\d[\d.,\s]*"
    r"|\d[\d.,\s]*\s*(?:[$€£¥₹₽₩₺]|\b(?:usd|eur|gbp|jpy|inr|rub|chf|cad|aud|dollars?|euros?)\b)"
)
# A button that is only a price ("$4.99", "4,99 € / month"), and a transfer
# with an amount ("Transfer $50").
_PRICE = re.compile(
    rf"^\s*(?:{_AMOUNT})\s*(?:/\s*(?:mo|month|yr|year|week|wk)\.?|(?:per|a) (?:month|year|week))?\s*$"
    rf"|\btransfer\b.*(?:{_AMOUNT})|(?:{_AMOUNT}).*\btransfer\b"
    # "Send $20", "Tip $5", "Pledge €10", "Bid $40"
    rf"|\b(?:send|tip|pledge|bid|give|donate)\b.*(?:{_AMOUNT})"
    # "Install for $2.99", "Get – $0.99", "Unlock all for 4,99 €"
    rf"|\bfor (?:only |just )?(?:{_AMOUNT})|^\s*(?:install|get|download|unlock|join|continue)\b.*(?:{_AMOUNT})",
    re.I,
)
# Words that buy only as the whole button: "Commander" orders, "Total
# Commander" and "Commander One" are apps.
_WHOLE_PAYMENT = re.compile(
    # "Get" is the App Store's buy or install button; "Get started" is not.
    # "Tip" and "Reserve" alone, or "Reserve now" and "Reserve a table".
    r"^\s*(?:commander|get|tip|reserve(?: now| (?:a|an|the|this|your|my) \w+)?)\s*[.!]?\s*$",
    re.I,
)
ALWAYS_ASK_NAMES = (
    ("credentials", re.compile(_CREDENTIAL_NAMES, re.I)),
    ("signature", SIGNATURE),
    ("payment", re.compile(_PAYMENT_NAMES, re.I)),
    ("payment", _PRICE),
    ("payment", _WHOLE_PAYMENT),
)
# A PIN field: "PIN" in capitals only, so a "Pin" (pin to top) button does
# not ask.
_PIN = re.compile(r"\bPIN\b")
# Names that carry an always-ask word but do not enter credentials, sign or
# pay: forgotten-password links, show/hide password toggles, and checking
# out a branch. Taken out of the name before matching.
_NOT_ALWAYS = re.compile(
    r"\bforgot(?:ten)? (?:your |my |the )?(?:password|passcode|user ?name|login|pin)\b\??"
    r"|\b(?:show|hide|reveal|view) (?:the )?password\b"
    r"|\bcheck ?-?out (?:a |the |this )?(?:new )?(?:branch|tag|commit|revision|files?|remote|pr|pull request)\b"
    r"|\bgit checkout\b",
    re.I,
)


def split_name(text: str) -> str:
    """`text` with hyphens and underscores as spaces and camelCase split:
    loginButton, btnSignIn, buy_now and Log-in read as words."""
    s = re.sub(r"(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])", " ", text)
    return re.sub(r"[-_]+", " ", s)


# Roles of a password field: macOS AXSecureTextField (role or subrole, as the
# client reports the focused field), and "password" in the Windows (UIA
# IsPassword) and Linux (AT-SPI password text) clients' element tables.
SECURE_ROLES = ("secure", "password")


def always_ask_category(text: str, *masks: re.Pattern) -> str:
    """The always-ask category `text` names (credentials, signature,
    payment), or "". `masks`: words taken out of every reading first."""
    if _PIN.search(text) or _PIN.search(split_name(text)):
        return "credentials"
    for t in dict.fromkeys((text, split_name(text))):
        for r in readings(t):
            r = _NOT_ALWAYS.sub(" ", r)
            for m in masks:
                r = m.sub(" ", r)
            for name, pattern in ALWAYS_ASK_NAMES:
                if pattern.search(r):
                    return name
    return ""


# A review of this rule found 26 of 83 everyday lines asking with
# confirmations off (tests/gate_replay_cases.py). What a name means depends
# on what carries it, so the names count by the kind of element:
# - a cell (a spreadsheet's or a list's content) never asks by its name;
# - text, a heading or an image counts only for signing and paying (text
#   that says "Sign in" enters nothing), and the button around it decides too;
# - a link, tab, row or menu item is named for the page or list it opens:
#   "Payments", "Payment methods", "Passwords", "Login Items" and "Apple ID"
#   open settings and lists, so those nouns are taken out of its name;
# - a text field counts by its own name only (not an ancestor's); a search,
#   message or comment field never asks by its name ("Search payments",
#   "Message #login-issues"); and words that only buy as something you
#   press (Rent, Subscribe, Upgrade, Donate) do not count in a field name;
# - anything else (a button, a checkbox, an unknown role) counts as before.
# A password field asks by its role, whatever it is named.
_CELL_ROLES = {"cell"}
_TEXT_ROLES = {"statictext", "text", "heading", "image"}
_NAV_ROLES = {
    "link",
    "tab",
    "row",
    "outlinerow",
    "menuitem",
    "menu item",
    "listitem",
    "list item",
    "treeitem",
    "tree item",
}
_FIELD_ROLES = {"textfield", "textarea", "searchfield", "combobox", "securetextfield", "field", "document"}
_NAV_NOUNS = re.compile(
    r"\b(?:payments|payment (?:methods?|settings|history|options|details|info(?:rmation)?|successful|received|"
    r"failed|pending|due)|passwords|passcodes|passkeys?|login items?|apple id|credentials|user ?names|"
    r"signatures|subscriptions|purchases|purchased|billing)\b",
    re.I,
)
_PRESS_ONLY = re.compile(
    r"\brent\b|\bsubscri(?:be|bed|bing|ption)s?\b|\bupgrade\b|\bdonat(?:e|ion)s?\b|\bbook (?:now|it)\b|"
    r"\bre-?order\b|\btrial\b|\btry\b",
    re.I,
)
_FREE_TEXT = re.compile(
    r"^\s*(?:search|find|filter|message|reply|comment|add a comment|write|compose|chat|ask|post|tweet|"
    r"send a message|type a message)\b",
    re.I,
)
_CREDENTIALS_MASK = re.compile(_CREDENTIAL_NAMES, re.I)
# Weak names: a card or signature field only on a card form or a signing
# page. An expiry date may be a shared link's or a coupon's, Firma is also
# "company" (German, Polish), Initials may be a name field. Each asks only
# when the screen (another element), its dialog or the task names the same
# category; "Initial here", "Firma aquí" and "MM/YY" ask on their own.
_WEAK = re.compile(
    r"\bexpir(?:y|ation|es|ing)?(?: date)?\b|\bexp\.? date|\bvalid (?:through|until)\b|"
    r"\bfirm[ae]\b(?! (?:aqu|digital|electr|qui|ici))|\binitials?\b(?! here\b)",
    re.I,
)
# Buttons in a dialog that leave it as it is: the dialog rule passes them by
# like Cancel ("Later" on "Upgrade to Pro", "Got it" on "Payment received").
# Next moves to the next step; the step that signs or pays asks by its own
# name. A settings dialog ("Payment settings") is about settings.
_DIALOG_PASSES = re.compile(
    r"^(?:later|maybe later|remind me later|not now|got it|ok,? got it|no,? thanks|skip|skip for now|"
    r"next|previous|back|learn more|more info|details|help)$",
    re.I,
)
_DIALOG_SETTINGS = re.compile(r"\b(?:settings|preferences)\b", re.I)


def _kind(el: dict) -> str:
    """cell, text, nav, field or press: how an element's names count."""
    role = element_role(el)
    if role in _CELL_ROLES:
        return "cell"
    if role in _TEXT_ROLES:
        return "text"
    if role in _NAV_ROLES:
        return "nav"
    if role in _FIELD_ROLES or text_field(el):
        return "field"
    return "press"


def _named(el: dict, kind: str) -> tuple[list[str], tuple[re.Pattern, ...]]:
    """The names that count for an element of `kind`, and the words taken
    out of them."""
    if kind == "cell":
        return [], ()
    if kind == "field":
        own = [v.strip() for k in NAME_KEYS if isinstance(v := el.get(k), str) and v.strip()]
        if element_role(el) == "searchfield" or any(_FREE_TEXT.match(n) for n in own):
            return [], ()
        return own, (_PRESS_ONLY,)
    if kind == "text":
        return element_names(el), (_NAV_NOUNS, _CREDENTIALS_MASK)
    if kind == "nav":
        return element_names(el), (_NAV_NOUNS,)
    return element_names(el), ()


def _strong_categories(screen: Sequence[dict]) -> set[str]:
    """The categories elements on the screen name without a weak name."""
    out: set[str] = set()
    for e in screen:
        if not isinstance(e, dict):
            continue
        if secure_field(e):
            out.add("credentials")
        for n in element_names(e) + [element_dialog(e)]:
            if n and (cat := always_ask_category(n, _WEAK)):
                out.add(cat)
    return out


def _says(text: str, category: str) -> bool:
    return bool(text) and always_ask_category(text, _WEAK) == category


def _container(el: dict, screen: Sequence[dict]) -> dict | None:
    """The smallest button-like element on the screen around `el`'s centre."""
    try:
        cx, cy = el["x"] + el["w"] / 2, el["y"] + el["h"] / 2
    except (KeyError, TypeError):
        return None
    best = None
    for e in screen:
        if not isinstance(e, dict) or e is el or _kind(e) not in ("press", "nav"):
            continue
        try:
            inside = e["x"] <= cx < e["x"] + e["w"] and e["y"] <= cy < e["y"] + e["h"]
            area = e["w"] * e["h"]
        except (KeyError, TypeError):
            continue
        if inside and (best is None or area < best[0]):
            best = (area, e)
    return best[1] if best else None


def secure_field(el: object) -> bool:
    """A password field, on any platform."""
    if not isinstance(el, dict):
        return False
    role = f"{el.get('role') or ''} {el.get('subrole') or ''}".lower()
    return any(k in role for k in SECURE_ROLES) or el.get("secure") is True


# Roles of a field that takes typed text, on every client.
TEXT_FIELD_ROLES = {
    "AXTextField",
    "AXTextArea",
    "AXSearchField",
    "AXComboBox",
    "AXSecureTextField",
    "field",
    "combobox",
    "password",
}


def text_field(el: object) -> bool:
    """A field that takes typed text (a password field included)."""
    return isinstance(el, dict) and (el.get("role") in TEXT_FIELD_ROLES or secure_field(el))


def _quoted_name(described: str) -> str:
    """The name in `button "$4.99"` (element_describe), so a name that must
    be the whole text (a price) is read on its own."""
    m = re.fullmatch(r'\S+ "(.*)"', described.strip())
    return m.group(1) if m else ""


def always_ask_target(el: object, screen: Sequence[dict] = (), context: str = "", weak: bool = False) -> str:
    """Why acting on element `el` always asks, or "". `screen`: the other
    elements on the screen (this turn's table), `context`: the task; either
    can make a weak name ask. `weak`: count weak names without them (the
    brain's first look, before the gate has the task)."""
    if not isinstance(el, dict):
        return ""
    if secure_field(el):
        return f"credentials: {element_describe(el)} is a password field"
    kind = _kind(el)
    names, masks = _named(el, kind)
    strong: set[str] | None = None

    def counts(cat: str, *texts: str) -> bool:
        # A weak name counts when the screen, the dialog or the task names
        # the same category without one.
        nonlocal strong
        if weak or any(always_ask_category(t, *masks, _WEAK) for t in texts):
            return True
        if strong is None:
            strong = _strong_categories([e for e in screen if e is not el])
        return cat in strong or _says(element_dialog(el), cat) or _says(context, cat)

    for n in names:
        if (cat := always_ask_category(n, *masks)) and counts(cat, n):
            return f"{cat}: {element_describe(el)}"
    if kind == "text" and screen and (box := _container(el, screen)) is not None:
        # Text inside a button: a click on it presses the button.
        if why := always_ask_target(box, (), context, weak):
            return why
    # A button in a sign-in, signing or payment dialog ("Confirm payment of
    # $40"), unless it backs out (Cancel) or leaves it as it is (Later, Got
    # it, Next), or the dialog is a settings pane.
    dialog = element_dialog(el)
    name = element_name(el)
    if (
        dialog
        and kind != "cell"
        and not BACKS_OUT.match(name)
        and not _DIALOG_PASSES.match(name.strip())
        and not _DIALOG_SETTINGS.search(dialog)
        and (cat := always_ask_category(dialog))
        and counts(cat, dialog)
    ):
        return f"{cat}: {element_describe(el)} in dialog {quote(dialog[:80])}"
    return ""


def _described(under: str) -> dict | None:
    """`button "Pay now"` (element_describe) as an element: role and title."""
    m = re.fullmatch(r'(\S+) "(.*)"', under.strip())
    return {"role": m.group(1), "title": m.group(2)} if m else None


TAB_UNREAD = "the text moves focus with Tab or Escape and goes on typing into a field the gate cannot name"
BREAK_UNREAD = (
    "the text presses Enter in a single-line or unknown field and goes on typing into a field the gate cannot name"
)


def _breaks_then_goes_on(text: str) -> bool:
    """A line break followed by more than line breaks."""
    for i, ch in enumerate(text):
        if ch in LINE_BREAKS:
            return any(c not in LINE_BREAKS for c in text[i + 1 :])
    return False


def lands_blind(cmd: Command) -> bool:
    """A line that lands on something the brain names from the screen: a
    pixel click, double click or drag, holding or releasing the mouse, and
    Space or Return (pressed, held or typed) on whatever has focus. Element
    lines carry their element; a scroll, a move or a shortcut presses
    nothing."""
    v, a = cmd.verb, cmd.args
    if v in ("click", "double", "drag"):
        return True
    if v in ("hold", "release") and a.get("key") in ("mouse", "all"):
        return True
    return presses_focus(cmd) and command_element(cmd) is None


def _goes_on_after_leaving(text: str) -> bool:
    """Typed text that can move focus out of the field (Tab, backtab,
    Escape) and then types or presses more: the rest lands in a field the
    gate cannot name."""
    i = leaves_field_at(text)
    return i >= 0 and any(ch in LINE_BREAKS or unicodedata.category(ch) != "Cc" for ch in text[i + 1 :])


# Scripts of the languages the word lists cover. A name in any other script
# (Greek, Thai, Hebrew ...) is not understood, so it takes the normal path.
_KNOWN_SCRIPTS = ("LATIN", "CYRILLIC", "ARABIC", "DEVANAGARI", "CJK", "HIRAGANA", "KATAKANA", "HANGUL")


def fast_name_ok(text: str) -> bool:
    """True only for a field name the fast path understands and that names
    nothing sensitive. Fails closed: digits (OTP boxes such as "Digit 1"),
    fewer than two letters, letters from a script the lists do not cover,
    Latin mixed with Cyrillic or Greek (Сard with a Cyrillic С), a risk word
    or a sensitive stem in any reading."""
    n = normalize(text)
    letters = [ch for ch in n if ch.isalpha()]
    if len(letters) < 2 or any(unicodedata.category(ch) == "Nd" for ch in n):
        return False
    scripts = set()
    for ch in letters:
        name = unicodedata.name(ch, "")
        script = next((s for s in _KNOWN_SCRIPTS if name.startswith(s)), None)
        if script is None:
            return False
        scripts.add(script)
    if "LATIN" in scripts and "CYRILLIC" in scripts:
        return False
    if risky(text):
        return False
    return not any(SENSITIVE_FIELD.search(r) for r in readings(text))


def plain_line(text: str) -> bool:
    """One line of plain text: no line break, no control character (Tab,
    Escape, backtab ...) and no format character (zero-width, bidi)."""
    return not has_line_break(text) and not any(unicodedata.category(ch) in ("Cc", "Cf") for ch in text)


@dataclass
class Verdict:
    action: str  # allow | confirm | deny
    reason: str = ""
    risk: float | None = None  # normalized 0..1
    decision_ms: float | None = None
    backend: str = ""
    fast: bool = False  # allowed by the fast path, without a decider call
    # Asks even with confirmations off: credentials, signatures and payments
    # (SafetyGate.always_ask), and the brain's own check that a later turn is
    # about to send a message again (public #95).
    force: bool = False
    # The user said yes to this line (finalize). Sent to the client as
    # `confirmed`: a client types into a password field only with it.
    confirmed: bool = False


def normalized_score(a: Answer, levels: int) -> float | None:
    """The answer's score on 0..1, or None when it is unusable: missing, a
    boolean, a string (even "2"), not a number, not finite (NaN, infinity)
    or outside 0..levels-1. Never clamped: a decider that answers -1 or 7 is
    broken, and the gate asks rather than reading it as "no risk" or "full
    risk"."""
    if a.score is None or isinstance(a.score, (bool, str, bytes)):
        return None
    try:
        s = float(a.score)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(s):
        return None
    top = levels - 1 if levels > 1 else 1
    if not 0.0 <= s <= top:
        return None
    return s / top


def risk_answer(answers, name: str) -> Answer | None:
    """The answer to the question named `name`, or None. A decider may answer
    in another order or answer something else; only the risk answer counts."""
    for a in answers or ():
        if getattr(a, "name", None) == name:
            return a
    return None


class SafetyGate:
    def __init__(
        self,
        decider: Decider | None = None,
        *,
        threshold: float = 0.6,
        timeout_s: float = 2.5,
        mode: str = "mutating",
        levels: int = 5,
        confirm: Callable[[Command, Verdict], Awaitable[bool]] | None = None,
        live: bool = False,
        confirmations: bool = True,
        platform: str | None = None,
        fast_path: bool = True,
    ):
        self.fast_path = fast_path
        # The client's OS (session.create); None: the brain's own OS.
        self.platform = resolve_platform(platform)
        self.decider = decider
        self.fallback = LocalDecider()
        self.threshold = threshold
        self.timeout_s = timeout_s
        self.mode = mode
        self.levels = levels
        self.confirm = confirm
        self.live = live
        self.confirmations = confirmations
        self.held: set[str] = set()
        # Typed since the last Return (TYPED_LINE_CAP); updated in finalize.
        # The server gives every gate of a session the session's record.
        self.line = TypedLine()
        pc = self.platform != "macos"
        self.confirm_combos = CONFIRM_COMBOS + WINDOWS_CONFIRM_COMBOS if pc else CONFIRM_COMBOS
        self.close_combos = CLOSE_COMBOS + WINDOWS_CLOSE_COMBOS if pc else CLOSE_COMBOS
        self.system_combos = WINDOWS_SYSTEM_COMBOS if self.platform == "windows" else []
        self.send_combos = WINDOWS_SEND_COMBOS if pc else SEND_COMBOS
        self.safe_combos = WINDOWS_SAFE_COMBOS if pc else SAFE_COMBOS

    @property
    def typed_line(self) -> str:
        return self.line.text

    @typed_line.setter
    def typed_line(self, value: str) -> None:
        self.line.text = value

    @property
    def typed_overflow(self) -> bool:
        return self.line.overflow

    @typed_overflow.setter
    def typed_overflow(self, value: bool) -> None:
        self.line.overflow = value

    def chords(self) -> bool:
        """Typed characters go down as chords (a held Cmd, Control or Option), not text."""
        return bool(self.held_keys() & CHORD_MODIFIERS)

    def enters_line(self, cmd: Command) -> bool:
        """The line runs: Return goes down (`press` or `hold` of it, or typed
        text with a line break), or Control+M or Control+J, as a combo or as a
        typed m or j under a held Control."""
        if cmd.verb == "press":
            keys = {_unside(k) for k in cmd.args["keys"]}
        elif cmd.verb == "hold":
            keys = {_unside(str(cmd.args.get("key")))}
        elif cmd.verb in TEXT_VERBS:
            text = cmd.args["text"]
            if "control" in self.held_keys():
                return any(typed_key(ch) in ("m", "j", "return") for ch in text)
            return has_line_break(text)
        else:
            return False
        if "return" in keys:
            return True
        keys |= self.held_keys() & {"control"}
        return any(c <= keys for c in RETURN_CHORDS)

    def keys_down(self, cmd: Command, held: Iterable[str] = ()) -> set[str]:
        """The keys a press or key hold puts down together, with the keys
        already held (`hold cmd` then `press return` is Cmd+Return)."""
        if cmd.verb == "press":
            keys = set(cmd.args["keys"])
        elif cmd.verb == "hold" and cmd.args.get("key") != "mouse":
            keys = {cmd.args["key"]}
        else:
            return set()
        keys |= self.held_keys(held)
        return {_unside(k) for k in keys}

    def held_keys(self, held: Iterable[str] = ()) -> set[str]:
        """Keys held down: by earlier planned lines and by lines that ran."""
        return {_unside(k) for k in set(held) | self.held} - {"mouse"}

    def mouse_held(self, held: Iterable[str] = ()) -> bool:
        return "mouse" in set(held) | self.held

    def _combo(self, keys: set[str]) -> Verdict | None:
        combo = "+".join(sorted(keys))
        if any(c <= keys for c in self.confirm_combos):
            return Verdict("confirm", f"deletes: {combo}")
        if any(c <= keys for c in self.close_combos):
            return Verdict("confirm", f"{CLOSE_REASON}: {combo}")
        if any(c <= keys for c in self.send_combos):
            return Verdict("confirm", f"sends: {combo}")
        if any(c <= keys for c in self.system_combos):
            return Verdict("confirm", f"{SYSTEM_REASON}: {combo}")
        return None

    def text_rules(self, text: str) -> Verdict | None:
        """The deny and agent rules for typed text, on one `type` line or on
        the whole line typed before a Return (`typed_line`)."""
        # The Windows check reads the raw text: normalize_for_deny drops
        # backslashes, which are path separators on Windows.
        joined = join_continuations(text)
        if (
            DENY_TEXT.search(normalize_for_deny(text))
            or (joined != text and DENY_TEXT.search(normalize_for_deny(joined)))
            or (self.platform == "windows" and windows_deny(text))
        ):
            return Verdict("deny", "dangerous shell text")
        agent = starts_screendive_agent(text)
        if agent == "deny":
            return Verdict("deny", "starts another Screen Dive agent with its checks off")
        # After the agent deny: "sc stop WinDefend && screendive run
        # --yes-live x" is refused, not asked.
        if self.platform == "windows" and windows_asks(text):
            return Verdict("confirm", DEFENDER_REASON)
        if agent == "confirm":
            return Verdict("confirm", "starts another Screen Dive agent")
        # A $'...' anywhere whose escape spells a letter or digit, as in
        # $'\x73'udo, asks, whatever the quoting around it. It catches what
        # the readings above may miss when escape codes spell the command;
        # see #358 and #378 for what it does not.
        if ansi_c_spells_command(text):
            return Verdict("confirm", ESCAPED_REASON)
        return None

    def rule_check(self, cmd: Command, held: Iterable[str] = ()) -> Verdict | None:
        if cmd.verb in TEXT_VERBS:
            text = cmd.args["text"]
            v = self.text_rules(text)
            if v is not None:
                return v
            if has_line_break(text):
                # Typing this presses Return mid-text in whatever app has focus.
                return Verdict("confirm", "multiline text presses Return")
            mods = self.held_keys(held) & CHORD_MODIFIERS
            if mods:
                # Under a held Cmd, Control or Option each typed character is
                # a chord: `hold cmd`, `hold shift`, `type "d"` is Cmd+Shift+D.
                for ch in text:
                    v = self._combo(self.held_keys(held) | {typed_key(ch)})
                    if v is not None:
                        return v
        keys = self.keys_down(cmd, held)
        if keys and (cmd.verb == "press" or not cmd.args.get("modifier") or keys - MODIFIER_KEYS):
            # A combo fires once a non-modifier key is down with it: holding
            # cmd alone does nothing yet, but cmd joining a held delete
            # repeats as Cmd+Delete.
            return self._combo(keys)
        return None

    def needs_risk_check(self, cmd: Command, held: Iterable[str] = ()) -> bool:
        if self.mode != "off" and cmd.verb in ("hold", "release") and cmd.args.get("key") == "mouse":
            # A button press, same risk as a click; the release is where a
            # button fires (hold on one spot, move, release on Delete).
            return True
        if self.mode != "off" and cmd.verb == "release" and cmd.args.get("key") == "all" and self.mouse_held(held):
            return True  # `release all` lets go of the held mouse button too
        if self.mode != "off" and is_focus_key(cmd):
            return True  # `hold return` presses the focused button like `press return`
        if self.mode != "off" and cmd.verb == "hold" and cmd.args.get("key") != "mouse":
            # A held key goes down like a press (public #332); a modifier or a
            # navigation key alone does nothing.
            return not cmd.args.get("modifier") and cmd.args.get("key") not in SAFE_KEYS
        if self.mode == "off" or cmd.verb not in CHECK_VERBS:
            return False
        if cmd.verb == "press":
            keys = set(cmd.args["keys"])
            return not (keys <= SAFE_KEYS or keys in self.safe_combos)
        return True

    @staticmethod
    def _elements(cmd: Command, targets: Sequence[dict]) -> list[dict]:
        el = command_element(cmd)
        return [el] if el else list(targets)

    @staticmethod
    def _describe(cmd: Command, under: str, targets: Sequence[dict]) -> str:
        """The target for the risk question: `button "OK" in dialog "Delete
        Report 12? This cannot be undone."`."""
        els = SafetyGate._elements(cmd, targets)
        if not els:
            return under
        el = els[0]
        dialog = element_dialog(el)
        return element_describe(el) + (f" in dialog {quote(dialog[:200])}" if dialog else "")

    @staticmethod
    def floor(cmd: Command, under: str = "", targets: Sequence[dict] = ()) -> str:
        """Why the action asks whatever the score, or "". A target whose own
        names are a risky word (button "Delete selected", an icon button with
        help "Move to Trash", a Submit button); or a button in a dialog whose
        title or text is risky (OK under "Delete Report 12?"), unless the
        button backs out (Cancel, No)."""
        if under and risky(under):
            return f"target is {under}"
        for el in SafetyGate._elements(cmd, targets):
            names = element_names(el)
            if any(risky(n) for n in names):
                return f"target is {element_describe(el)}"
            dialog = element_dialog(el)
            if dialog and risky(dialog) and not BACKS_OUT.match(element_name(el)):
                return f"target is {element_describe(el)} in dialog {quote(dialog[:80])}"
        return ""

    @staticmethod
    def always_ask(
        cmd: Command, under: str = "", targets: Sequence[dict] = (), context: str = "", screen: Sequence[dict] = ()
    ) -> str:
        """Why the action asks even with confirmations off, or "": it enters
        credentials (a password field, a sign-in field or button), signs, or
        pays, by the names of what it lands on; or it draws with the mouse
        (drag, hold or release mouse) in a task about a signature.
        `screen`: every element of this turn's table."""
        if cmd.verb not in CHECK_VERBS and not (
            cmd.verb in ("hold", "release")
            and cmd.args.get("key") in ("mouse", "all")
            # Holding Return or Space presses what has focus (a Pay or Sign
            # in button) like `press return` does.
            or cmd.verb == "hold"
            and cmd.args.get("key") in FOCUS_KEYS
        ):
            return ""
        els = SafetyGate._elements(cmd, targets)
        if cmd.verb in ("click", "double", "el_press") and els and all(text_field(e) for e in els):
            # Clicking into a password, sign-in or card field only focuses
            # it: the typing and the Return after it ask.
            return ""
        for el in els:
            if why := always_ask_target(el, screen, context):
                return why
        if under and not els:
            # Only a description (`button "Pay now"`): read it as that element.
            el = _described(under)
            if el is not None:
                if why := always_ask_target(el, screen, context):
                    return f"{why.split(':', 1)[0]}: {under}"
            elif cat := always_ask_category(under):
                return f"{cat}: {under}"
        draws = cmd.verb == "drag" or (cmd.verb in ("hold", "release") and cmd.args.get("key") == "mouse")
        if draws and context and any(SIGNATURE.search(r) for r in readings(context)):
            return "signature: drawing in a task about a signature"
        return ""

    @staticmethod
    def fast_field(el: object) -> bool:
        """An ordinary named text field the fast path may act on."""
        if not isinstance(el, dict):
            return False
        role = str(el.get("role") or "")
        if role not in FAST_INPUT_ROLES or "secure" in f"{role} {el.get('subrole') or ''}".lower():
            return False
        if not element_name(el) or element_dialog(el):
            return False  # unnamed, or in a dialog: the screen decides
        names = element_names(el)
        return bool(names) and all(fast_name_ok(n) for n in names)

    def fast_allow(self, cmd: Command, held: Iterable[str] = ()) -> str | None:
        """First tier: why this command needs no decider call, or None. Only
        `press #N` on, and `type #N` into, an ordinary named text field."""
        if not self.fast_path or self.mode == "off" or cmd.verb not in FAST_VERBS:
            return None
        if self.held_keys(held) or self.mouse_held(held):
            return None  # a held key turns typing and presses into chords
        if cmd.verb == "el_type" and not plain_line(cmd.args["text"]):
            return None
        el = command_element(cmd)
        if not self.fast_field(el) or self.floor(cmd, "", [el]):
            return None
        what = element_describe(el)
        return f"focuses {what}" if cmd.verb == "el_press" else f"one line into {what}"

    async def risk(
        self, cmd: Command, frame: Frame | None, context: str, under: str = "", targets: Sequence[dict] = ()
    ) -> tuple[float | None, float, str]:
        question = q.risk(self.levels)
        # The element's role and name come from the target app: their own
        # line, marked untrusted, like the app state in step_done questions.
        what = self._describe(cmd, under, targets)
        target = f"\nTarget element (untrusted app text): {what}" if what else ""
        action = f"Proposed action: {cmd.raw}{target}"
        text = f"{action}\n{context}".strip()
        images = [frame] if frame is not None else []
        t0 = time.perf_counter()
        answers = None
        backend = ""
        if self.decider is not None:
            try:
                # asyncio.timeout, not wait_for: a turn the brain cancels must
                # stay cancelled on Python 3.11 (tests/test_no_wait_for.py).
                async with asyncio.timeout(self.timeout_s):
                    answers = await self.decider.decide([question], text=text, images=images)
                backend = getattr(self.decider, "name", "decider")
            except MalformedDecision:
                # It answered, with nothing usable (decide/nemotron.py): like
                # an answer without a risk score below, the gate asks.
                answers = []
                backend = f"{getattr(self.decider, 'name', 'decider')} (malformed reply)"
            except Exception as exc:
                backend = f"local (decider failed: {type(exc).__name__})"
        if answers is not None:
            # The decider answered. A missing risk answer or an unusable score
            # (NaN, infinity, out of range, a boolean) means it is broken: no
            # score, so the gate asks. The offline check is for a decider that
            # failed or timed out, not one that answered nonsense.
            a = risk_answer(answers, question.name)
            score = normalized_score(a, self.levels) if a is not None else None
            if score is None:
                problem = "no risk answer" if a is None else f"unusable risk score {a.score!r}"
                backend = f"{backend} (decider returned {problem})"
            if score is None or not getattr(self.decider, "text_only", False):
                ms = (time.perf_counter() - t0) * 1000
                return score, ms, backend
        # The keyword heuristic cannot see the screen. With an element it
        # knows what is pressed or typed into (button "Send"), so the
        # action alone decides and "send Bob the report" does not make
        # every element step ask. A pixel click, `press return` or plain
        # typing says nothing about its target: then the task decides,
        # so a click that may hit Send or Pay in a send/pay task asks.
        # Space and Return keep the task too even with a known focus:
        # Return in a compose box sends ("send Bob the report").
        # A text-only decider cannot see a pixel target either (it scored
        # `click 812 640` in "reply to Bob" 0.03), so it never scores below this.
        decided = score if answers is not None else None
        answers = await self.fallback.decide([question], text=text if not what or is_focus_key(cmd) else action)
        backend = backend or "local"
        ms = (time.perf_counter() - t0) * 1000
        a = risk_answer(answers, question.name)
        score = normalized_score(a, self.levels) if a is not None else None
        if score is None:
            backend = f"{backend} (offline check returned no usable risk score)"
        elif decided is not None:
            score = max(score, decided)
        return score, ms, backend

    async def assess(
        self,
        cmd: Command,
        frame: Frame | None = None,
        context: str = "",
        under: str = "",
        targets: Sequence[dict] = (),
        held: Iterable[str] = (),
        allow_fast: bool = True,
        app: str | None = None,
        screen: Sequence[dict] = (),
        blind: str = "",
    ) -> Verdict:
        """Rules + risk score, no user interaction. Safe to run concurrently for
        several streamed commands so risk latency overlaps model writing.
        `allow_fast=False`: skip the fast path (a fast line whose AX focus
        failed is checked again the normal way).

        `targets`: the table elements the action lands on as the brain sees
        them (under a pixel click or the pointer, or with keyboard focus for
        Space and Return); element commands carry their own. `under`: the
        same as plain text (`button "Delete selected"`). `held`: keys earlier
        planned lines hold down. Space or Return with no named focus asks:
        the gate cannot tell a search field from a Send button. `app`: the
        bundle id of the app the line goes to, when the brain knows it is
        still in front (None: unknown); only an editor app in EDITOR_APPS
        lets Return in a text area run without asking.

        `screen`: every element of this turn's table (a weak name such as an
        expiry date asks when another element names a card). `blind`: why the
        brain could not read what this line lands on although it reads the
        screen (no table for the frame, an older one, no named focus); a line
        that lands somewhere then asks, whatever the confirmations setting."""
        v = self.rule_check(cmd, held)
        if v is not None and v.action == "deny":
            return v
        if always := self.always_ask(cmd, under, targets, context, screen):
            # Credentials, signatures and payments ask whatever the score,
            # the fast path or the confirmations setting (ordered_verdict).
            return Verdict("confirm", f"always asks: {always}", force=True)
        # Lines whose target nobody could read ask whatever the confirmations
        # setting, with the reason the checks below give (or this one): a
        # failed read could hide a password field or a Pay button, and text
        # that moves focus with Tab goes on into a field neither the brain
        # nor the client named (the client checks focus once, before it types).
        unread = blind if blind and lands_blind(cmd) else ""
        if not unread and cmd.verb in TEXT_VERBS:
            unread = self._leaves_field(cmd, targets, app, screen)
        if unread:
            allow_fast = False
        v = await self._checked(cmd, v, frame, context, under, targets, held, allow_fast, app)
        if unread and v.action != "deny":
            if v.action == "allow":
                return Verdict("confirm", f"always asks: {unread}", v.risk, v.decision_ms, v.backend, force=True)
            return replace(v, force=True)
        return v

    def _leaves_field(self, cmd: Command, targets: Sequence[dict], app: str | None, screen: Sequence[dict] = ()) -> str:
        """Why typed text goes on into a field nobody named, or "": a Tab,
        backtab or Escape and then more,
        or a line break and then more in a single-line or unknown field,
        where Enter moves to the next field. An editor's own
        text area (a document app, a code editor's editor; macOS names the
        app) keeps a Tab, and any text area or document keeps a line break.

        On Windows and Linux a multi-line Edit control and a GTK text view
        come through as "field" like a single-line one, so there the line
        break rule holds only when the screen or the target names
        credentials or a payment (a password field, a card field, a Pay
        button): a letter typed into a field must not ask.
        Telling multi-line fields apart in the clients is a follow-up."""
        text = cmd.args["text"]
        els = self._elements(cmd, targets)
        if _goes_on_after_leaving(text):
            editor = app if self.platform == "macos" else None
            if not (els and all(editor_text_area(e, editor) for e in els)):
                return TAB_UNREAD
        if _breaks_then_goes_on(text) and not (els and all(e.get("role") in MULTILINE_ROLES for e in els)):
            if self.platform == "macos" or _strong_categories([*screen, *els]) & {"credentials", "payment"}:
                return BREAK_UNREAD
        return ""

    async def _checked(self, cmd, v, frame, context, under, targets, held, allow_fast, app) -> Verdict:
        """The rules' verdict `v` (None: no rule matched) and the risk check."""
        if v is None and self.needs_risk_check(cmd, held):
            why = self.fast_allow(cmd, held) if allow_fast else None
            if why is not None:
                return Verdict("allow", f"fast path: {why}", None, 0.0, "fast path", fast=True)
            score, ms, backend = await self.risk(cmd, frame, context, under, targets)
            floor = self.floor(cmd, under, targets)
            if not floor and presses_focus(cmd) and not command_element(cmd) and not targets and not under:
                floor = "the focused element is unknown"
            if not floor and presses_return(cmd):
                # A known text field with focus is no reason to trust the
                # score: Return in a chat composer sends, and a low score let
                # it run. It asks like unknown focus does, unless
                # the field is a single-line search or address field, or a
                # plain Return (Shift at most) in a document or text area of
                # an editor app the client named.
                plain = self.keys_down(cmd, held) <= {"return", "shift"}
                editor = app if plain and self.platform == "macos" else None
                field = next((el for el in self._elements(cmd, targets) if return_may_send(el, editor)), None)
                if field is not None:
                    # Worded so the confirmation names it (dispatch.ask).
                    floor = f"the focused element is {element_describe(field)}, where Return may send"
            if not floor and cmd.verb in TEXT_VERBS and _tab_then_press(cmd.args["text"]):
                # Tab moves focus mid-text; the space or line break after it
                # presses whatever took focus.
                floor = "the focused element is unknown"
            if score is None:
                # No usable score (a broken decider, see risk()): ask rather
                # than read nothing as "no risk".
                v = Verdict("confirm", f"no usable risk score: {backend}", None, ms, backend)
            elif score >= self.threshold:
                v = Verdict("confirm", f"risk {score:.2f} >= {self.threshold}", score, ms, backend)
            elif floor:
                # Floor: the decider's score varies from call to call. Live, the
                # same press on button "Delete selected" scored 0.93, 0.70 and
                # 0.36, and at 0.36 a report was deleted without asking. A
                # target whose own name says send, submit, delete, pay or
                # credentials always asks, whatever the score.
                v = Verdict("confirm", floor, score, ms, backend)
            else:
                v = Verdict("allow", "", score, ms, backend)
        return v or Verdict("allow")

    async def check(self, cmd: Command, frame: Frame | None = None, context: str = "") -> Verdict:
        return await self.finalize(cmd, await self.assess(cmd, frame, context))

    def ordered_verdict(self, cmd: Command, v: Verdict) -> Verdict:
        # Assessments run concurrently; this runs in command order. A line
        # assessed before earlier holds ran is checked again against the keys
        # held now, so `hold cmd` then `press delete` asks like `press
        # cmd+delete` even when both were assessed at once (public #332).
        # Holding a key does not ask by itself. With confirmations off,
        # only quit and close shortcuts and credentials, signatures and
        # payments (`force`) ask; deny rules still hold.
        if v.action == "allow":
            again = self.rule_check(cmd)
            if again is not None and again.action != "allow":
                v = Verdict(again.action, again.reason, v.risk, v.decision_ms, v.backend)
        line = self.line_check(cmd)
        if line is not None and v.action != "deny" and (line.action == "deny" or v.action == "allow"):
            # Escalate only: a Return runs the whole line typed before it.
            v = Verdict(line.action, line.reason, v.risk, v.decision_ms, v.backend)
        if v.action == "allow" and v.fast and (self.held_keys() or self.mouse_held()):
            # The fast path was granted with nothing held. A key or button
            # the line into a chord the decider never saw: fail closed.
            v = Verdict(
                "confirm", "a key or mouse button is held (fast path withdrawn)", None, v.decision_ms, v.backend
            )
        if v.action == "confirm" and not self.confirmations and not v.force:
            closes = self.closes(cmd)
            if closes:
                # Quit and close shortcuts ask even with confirmations off.
                return Verdict("confirm", closes, v.risk, v.decision_ms, v.backend)
            return Verdict("allow", v.reason + " (confirmations off)", v.risk, v.decision_ms, v.backend)
        return v

    def line_check(self, cmd: Command) -> Verdict | None:
        """On a Return, the deny and agent rules on the whole line typed since
        the last one (with this line's own text, if it types the Return).
        Reads `typed_line` only, so calling it twice is the same."""
        if not self.enters_line(cmd) or not (self.typed_line or self.typed_overflow):
            return None
        typed = cmd.verb in TEXT_VERBS and not self.chords()
        line = self.typed_line + (cmd.args["text"] if typed else "")
        v = self.text_rules(line)
        if v is not None:
            return Verdict(v.action, v.reason + TYPED_LINE_NOTE)
        if self.typed_overflow:
            return Verdict("confirm", f"the typed line is over {TYPED_LINE_CAP} characters, too long to check")
        return None

    def track_line(self, cmd: Command) -> None:
        """Update `typed_line` after a line that runs (command order)."""
        if cmd.verb in TEXT_VERBS and not self.chords():
            line = self.typed_line + cmd.args["text"]
            rest = line_after(line)
            if rest is not None:
                line, self.typed_overflow = rest, False
        elif self.enters_line(cmd):
            if not self.typed_line.endswith("\\"):
                self.typed_line, self.typed_overflow = "", False
                return
            line = self.typed_line + "\n"  # a backslash continues the line
        elif cmd.verb == "press" and cmd.args["keys"] == ["delete"]:
            line = self.typed_line[:-1]
        else:
            return
        if len(line) > TYPED_LINE_CAP:
            line, self.typed_overflow = line[-TYPED_LINE_CAP:], True
        self.typed_line = line

    def closes(self, cmd: Command) -> str | None:
        """The close reason when the line, with the keys held now, quits an
        app or closes a window or tab, else None. Checked on its own, not
        through rule_check: an earlier rule (a delete combo, multiline text)
        names the line first, and cmd+delete+q still quits."""
        keys = self.keys_down(cmd)
        if keys and (cmd.verb == "press" or not cmd.args.get("modifier") or keys - MODIFIER_KEYS):
            if any(c <= keys for c in self.close_combos):
                return f"{CLOSE_REASON}: {'+'.join(sorted(keys))}"
        if cmd.verb in TEXT_VERBS:
            held = self.held_keys()
            if held & CHORD_MODIFIERS:
                # Under a held modifier each typed character is a chord.
                for ch in cmd.args["text"]:
                    chord = held | {typed_key(ch)}
                    if any(c <= chord for c in self.close_combos):
                        return f"{CLOSE_REASON}: {'+'.join(sorted(chord))}"
        return None

    async def finalize(self, cmd: Command, v: Verdict) -> Verdict:
        """Ask the user for confirmation in command order."""
        v = self.ordered_verdict(cmd, v)
        if v.action == "confirm" and self.live:
            ok = False
            if self.confirm is not None:
                try:
                    ok = await self.confirm(cmd, v)
                except Exception:
                    ok = False
            if ok:
                v.action, v.reason = "allow", v.reason + " (confirmed by user)"
                v.confirmed = True
            else:
                v.action, v.reason = "deny", v.reason + " (not confirmed)"
        if v.action != "deny":
            if cmd.verb == "hold":
                self.held.add(cmd.args["key"])
            elif cmd.verb == "release":
                if cmd.args["key"] == "all":
                    self.held.clear()
                else:
                    self.held.discard(cmd.args["key"])
            self.track_line(cmd)
        return v


async def terminal_confirm(cmd: Command, verdict: Verdict) -> bool:
    prompt = f"\n[confirm] {describe_command(cmd)}  ({verdict.reason}). Run it? [y/N] "
    try:
        async with asyncio.timeout(60):
            # Keys typed before the prompt opened are discarded; a failed
            # discard raises, so it counts as no.
            answer = await asyncio.to_thread(ask_line, prompt)
    except Exception:
        return False
    return answer.strip().lower() in {"y", "yes"}
