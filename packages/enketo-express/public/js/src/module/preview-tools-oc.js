/**
 * Form preview tools for Study Designer (AI Assistant UX pass): annotations (N8) show each question's name, type,
 * required flag, relevance, constraint and calculation, read from the rendered form's own attributes. Preview only:
 * enketo-webform-oc.js calls init() only when settings.type is 'preview'. Nothing here is submitted or focusable, and
 * no message is accepted from any window but the parent at parent_window_origin.
 */

export const ANNOTATE_CLASS = 'oc-annotate';
export const ANNOTATE_MESSAGE = 'oc-preview-annotate';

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
    if (!control) {
        return [];
    }
    const path = control.dataset.name || control.getAttribute('name') || '';
    const name = path.split('/').filter(Boolean).pop();
    if (!name) {
        return [];
    }
    const out = [{ text: name, kind: 'name' }];
    const type = control.dataset.typeXml;
    if (type) {
        out.push({ text: TYPE_NAMES[type] || type, kind: 'type' });
    }
    if (control.hasAttribute('data-required')) {
        out.push({ text: 'required', kind: 'required' });
    }
    if (control.dataset.relevant) {
        out.push({
            text: `shown if ${shortenPaths(control.dataset.relevant)}`,
            kind: 'relevant',
        });
    }
    if (control.dataset.constraint) {
        out.push({
            text: `constraint: ${shortenPaths(control.dataset.constraint)}`,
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
    formEl.addEventListener('addrepeat', () => addAnnotations(formEl));
    win.addEventListener('message', (event) => {
        if (isAnnotateMessage(event, settings.parentWindowOrigin, win.parent)) {
            setAnnotations(formEl, event.data.on);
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
};
