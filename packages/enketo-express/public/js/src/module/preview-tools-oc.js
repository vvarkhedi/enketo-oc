/**
 * Form preview tools for Study Designer (AI Assistant UX pass). Flags (N9) let a designer mark a question for follow-up.
 * Annotations (N8) show each question's name, type,
 * required flag, relevance, constraint and calculation, read from the rendered form's own attributes. Preview only:
 * enketo-webform-oc.js calls init() only when settings.type is 'preview'. Nothing here is submitted or focusable, and
 * no message is accepted from any window but the parent at parent_window_origin.
 */

export const ANNOTATE_CLASS = 'oc-annotate';
export const ANNOTATE_MESSAGE = 'oc-preview-annotate';
export const FLAG_MESSAGE = 'oc-preview-flag';
export const FLAGGED_MESSAGE = 'oc-preview-flagged';

const FLAG_CLASS = 'oc-flag';
const FLAGGED_CLASS = 'oc-flagged';
const MAX_LABEL = 200;

const ANNOTATIONS_CLASS = 'oc-annotations';
const STYLE_ID = 'oc-preview-tools-style';

// The XLSForm names designers know, for the XForm types enketo renders.
const TYPE_NAMES = {
    select1: 'select_one',
    select: 'select_multiple',
    int: 'integer',
    dateTime: 'datetime',
    string: 'text',
};

const STYLE = `
.${ANNOTATIONS_CLASS} { display: none; flex-wrap: wrap; gap: 4px; margin: 6px 0 4px; }
form.or.${ANNOTATE_CLASS} .${ANNOTATIONS_CLASS} { display: flex; }
.${ANNOTATIONS_CLASS} span { font: 11.5px/1.2 ui-monospace, Menlo, Consolas, monospace; background: #eef2f7; color: #1f3a5a;
  border: 1px solid #d4dde8; border-radius: 4px; padding: 2px 6px; overflow-wrap: anywhere; }
.${ANNOTATIONS_CLASS} span.oc-annotation--required { background: #fdecea; color: #8a1f1f; border-color: #f3c6c1; }
.${ANNOTATIONS_CLASS} span.oc-annotation--relevant { background: #e9f7ef; color: #1b5e3a; border-color: #bfe3cd; }
form.or .question.oc-has-flag { position: relative; }
.${FLAG_CLASS} { position: absolute; top: 6px; right: 6px; z-index: 2; opacity: 0; font-size: 12px; padding: 3px 8px;
  border: 1px solid #d0d0d0; border-radius: 6px; background: #fff; color: #8a4500; cursor: pointer; }
.question:hover > .${FLAG_CLASS}, .question:focus-within > .${FLAG_CLASS}, .${FLAG_CLASS}:focus-visible { opacity: 1; }
.${FLAG_CLASS}:focus-visible { outline: 3px solid #272948; outline-offset: 2px; }
.question.${FLAGGED_CLASS} { background: #fff4e5; border-radius: 6px; }
.question.${FLAGGED_CLASS} > .${FLAG_CLASS} { opacity: 1; background: #8a4500; color: #fff; border-color: #8a4500; }
@media (prefers-reduced-motion: reduce) { .${FLAG_CLASS} { transition: none; } }
`;

/**
 * An XPath expression with every node path shortened to its last step: /data/group/x and ../x become x. Functions,
 * operators and literals stay as they are; a quoted string is left alone.
 *
 * @param {string} expr - an expression from data-relevant, data-constraint or data-calculate
 * @return {string} the expression as the annotation shows it
 */
export function shortenPaths(expr) {
    if (typeof expr !== 'string') {
        return '';
    }
    return expr
        .split(/('[^']*'|"[^"]*")/)
        .map((part, i) =>
            i % 2 === 1
                ? part
                : part.replace(
                      /(?:\/|\.\.\/|\.\/)?(?:[A-Za-z_][\w.-]*\/|\.\.\/)+([A-Za-z_][\w.-]*)/g,
                      '$1'
                  )
        )
        .join('')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * An OpenClinica expression without the clauses OpenClinica adds for discrepancy notes
 * (or comment-status(x_comment)='new' ...), and without the brackets they leave around the designer's own expression.
 *
 * @param {string} expr - a data-constraint or data-relevant value
 * @return {string} the designer's own expression
 */
export function withoutNoteClauses(expr) {
    if (typeof expr !== 'string') {
        return '';
    }
    const own = expr
        .replace(/\s+or\s+comment-status\([^)]*\)\s*=\s*'[^']*'/g, '')
        .trim();
    const wrapped = /^\((.*)\)$/.exec(own);
    // Unwrap only one pair that encloses the whole expression: "(a) or (b)" keeps its brackets.
    if (wrapped && !/\)[^(]*\(/.test(wrapped[1])) {
        return wrapped[1].trim();
    }
    return own;
}

/** The XLSForm type of a question: its control says select_one or select_multiple, its data type says the rest. */
function typeOf(control) {
    if (
        control.type === 'radio' ||
        (control.tagName === 'SELECT' && !control.multiple)
    ) {
        return 'select_one';
    }
    if (
        control.type === 'checkbox' ||
        (control.tagName === 'SELECT' && control.multiple)
    ) {
        return 'select_multiple';
    }
    const type = control.dataset.typeXml;
    return type ? TYPE_NAMES[type] || type : null;
}

/** The question's first control that carries its node: radios and checkboxes have data-name, the rest name. */
function controlOf(question) {
    return question.querySelector(
        'input[data-name], select[data-name], textarea[data-name], input[name^="/"], select[name^="/"], textarea[name^="/"]'
    );
}

/**
 * The annotations of one question as [{ text, kind }], or [] when it has no node.
 *
 * @param {Element} question - a .question element of the rendered form
 * @return {Array<{text: string, kind: string}>} its badges, in reading order
 */
export function describeQuestion(question) {
    const control = controlOf(question);
    // OpenClinica's discrepancy-note fields (hidden x_comment questions) are not the designer's questions.
    if (!control || question.classList.contains('or-appearance-dn')) {
        return [];
    }
    const path = control.dataset.name || control.getAttribute('name') || '';
    const name = path.split('/').filter(Boolean).pop();
    if (!name) {
        return [];
    }
    const out = [{ text: name, kind: 'name' }];
    const type = typeOf(control);
    if (type) {
        out.push({ text: type, kind: 'type' });
    }
    if (control.hasAttribute('data-required')) {
        out.push({ text: 'required', kind: 'required' });
    }
    if (control.dataset.relevant) {
        out.push({
            text: `shown if ${shortenPaths(
                withoutNoteClauses(control.dataset.relevant)
            )}`,
            kind: 'relevant',
        });
    }
    if (control.dataset.constraint) {
        out.push({
            text: `constraint: ${shortenPaths(
                withoutNoteClauses(control.dataset.constraint)
            )}`,
            kind: 'constraint',
        });
    }
    if (control.hasAttribute('data-calculate')) {
        out.push({ text: 'calculated', kind: 'calculated' });
    }
    return out;
}

/** Where a question's badges go: after its label (or the legend of a select's fieldset), or first in the question. */
function insertBadges(question, badges) {
    const legend = question.querySelector(
        ':scope > fieldset > legend, :scope > legend'
    );
    if (legend) {
        legend.after(badges);
        return;
    }
    const labels = question.querySelectorAll(':scope > .question-label');
    if (labels.length) {
        labels[labels.length - 1].after(badges);
        return;
    }
    question.prepend(badges);
}

/**
 * Adds the badge row to every question that has none yet (so it can run again after a repeat is added).
 *
 * @param {Element} formEl - the form.or element
 */
export function addAnnotations(formEl) {
    formEl.querySelectorAll('.question').forEach((question) => {
        if (
            question.querySelector(
                `:scope > .${ANNOTATIONS_CLASS}, :scope > fieldset > .${ANNOTATIONS_CLASS}`
            )
        ) {
            return;
        }
        const items = describeQuestion(question);
        if (!items.length) {
            return;
        }
        const row = document.createElement('span');
        row.className = ANNOTATIONS_CLASS;
        row.dataset.annotationsFor = items[0].text;
        items.forEach((item) => {
            const badge = document.createElement('span');
            badge.className = `oc-annotation--${item.kind}`;
            badge.textContent = item.text;
            row.append(badge);
        });
        insertBadges(question, row);
    });
}

/**
 * Shows or hides the annotations.
 *
 * @param {Element} formEl - the form.or element
 * @param {boolean} on - whether to show them
 */
export function setAnnotations(formEl, on) {
    formEl.classList.toggle(ANNOTATE_CLASS, on === true);
}

function injectStyle(doc) {
    if (doc.getElementById(STYLE_ID)) {
        return;
    }
    const style = doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = STYLE;
    doc.head.append(style);
}

/**
 * Whether a message is the annotations toggle from the parent Study Designer page: from the parent window, from
 * exactly parent_window_origin, and well-formed.
 *
 * @param {MessageEvent} event - a message event
 * @param {string} origin - settings.parentWindowOrigin
 * @param {Window} parent - the window allowed to send it
 * @return {boolean} whether to act on it
 */
export function isAnnotateMessage(event, origin, parent) {
    return (
        !!origin &&
        event.origin === origin &&
        event.source === parent &&
        !!event.data &&
        event.data.type === ANNOTATE_MESSAGE &&
        typeof event.data.on === 'boolean'
    );
}

/** The question's label as plain text, for the flag's note: the active language's label, whitespace collapsed. */
function labelOf(question) {
    const label =
        question.querySelector('.question-label.active') ||
        question.querySelector('.question-label');
    const text = label ? label.textContent.replace(/\s+/g, ' ').trim() : '';
    return text.length > MAX_LABEL ? `${text.slice(0, MAX_LABEL - 1)}…` : text;
}

/**
 * Adds a "Flag" button to every question with a node that has none yet (N9). A click posts the question's name and
 * label to the parent at parent_window_origin; nothing is stored here. The button is a plain button: it is not part of
 * the form's data.
 *
 * @param {Element} formEl - the form.or element
 * @param {(message: {type: string, name: string, label: string}) => void} post - sends a message to the parent
 */
export function addFlagButtons(formEl, post) {
    formEl.querySelectorAll('.question').forEach((question) => {
        if (question.querySelector(`:scope > .${FLAG_CLASS}`)) {
            return;
        }
        const items = describeQuestion(question);
        if (!items.length) {
            return;
        }
        const name = items[0].text;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = FLAG_CLASS;
        button.dataset.flagFor = name;
        button.textContent = '⚑ Flag';
        button.setAttribute('aria-label', `Flag ${name} for follow-up`);
        button.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            post({ type: FLAG_MESSAGE, name, label: labelOf(question) });
        });
        question.classList.add('oc-has-flag');
        question.append(button);
    });
}

/**
 * Marks the questions Study Designer says are flagged (their names), and unmarks the rest.
 *
 * @param {Element} formEl - the form.or element
 * @param {Array<string>} names - the flagged questions' names
 */
export function markFlagged(formEl, names) {
    const flagged = new Set(Array.isArray(names) ? names : []);
    formEl.querySelectorAll(`.${FLAG_CLASS}`).forEach((button) => {
        const on = flagged.has(button.dataset.flagFor);
        button.parentElement.classList.toggle(FLAGGED_CLASS, on);
        button.textContent = on ? '⚑ Flagged' : '⚑ Flag';
    });
}

/**
 * Whether a message is the list of flagged questions from the parent page, sent like the annotations toggle.
 *
 * @param {MessageEvent} event - a message event
 * @param {string} origin - settings.parentWindowOrigin
 * @param {Window} parent - the window allowed to send it
 * @return {boolean} whether to act on it
 */
export function isFlaggedMessage(event, origin, parent) {
    return (
        !!origin &&
        event.origin === origin &&
        event.source === parent &&
        !!event.data &&
        event.data.type === FLAGGED_MESSAGE &&
        Array.isArray(event.data.names) &&
        event.data.names.every((n) => typeof n === 'string')
    );
}

/**
 * Sets up the preview tools on a rendered preview form.
 *
 * @param {Element} formEl - the form.or element
 * @param {{annotate?: string, parentWindowOrigin?: string}} settings - the page's settings
 * @param {Window} win - the page's window
 */
export function init(formEl, settings, win = window) {
    injectStyle(win.document);
    addAnnotations(formEl);
    setAnnotations(
        formEl,
        settings.annotate === '1' || settings.annotate === 'true'
    );
    const origin = settings.parentWindowOrigin;
    // Flags need the page that asked for them to be there to take them: only with flag=1 and a parent origin.
    const flags =
        (settings.flag === '1' || settings.flag === 'true') &&
        !!origin &&
        win.parent !== win;
    const post = (message) => win.parent.postMessage(message, origin);
    if (flags) {
        addFlagButtons(formEl, post);
    }
    formEl.addEventListener('addrepeat', () => {
        addAnnotations(formEl);
        if (flags) {
            addFlagButtons(formEl, post);
        }
    });
    win.addEventListener('message', (event) => {
        if (isAnnotateMessage(event, origin, win.parent)) {
            setAnnotations(formEl, event.data.on);
        } else if (flags && isFlaggedMessage(event, origin, win.parent)) {
            markFlagged(formEl, event.data.names);
        }
    });
}

export default {
    init,
    addAnnotations,
    setAnnotations,
    describeQuestion,
    shortenPaths,
    isAnnotateMessage,
    addFlagButtons,
    markFlagged,
    isFlaggedMessage,
};
