import {
    ANNOTATE_CLASS,
    addFlagButtons,
    isFlaggedMessage,
    markFlagged,
    addAnnotations,
    describeQuestion,
    init,
    isAnnotateMessage,
    setAnnotations,
    shortenPaths,
    withoutNoteClauses,
} from '../../public/js/src/module/preview-tools-oc';

const parser = new DOMParser();

// The markup enketo-transformer renders for a few questions: a required radio question, a date shown only when it
// says yes with a constraint, a note with no node, and a calculated read-only item.
const FORM = `
<form class="or">
  <fieldset class="question simple-select">
    <fieldset><legend><span lang="" class="question-label active">Did the participant have an exacerbation?</span></legend>
      <div class="option-wrapper">
        <label><input type="radio" name="/data/exac/exac_yn" data-name="/data/exac/exac_yn" value="yes" data-type-xml="select1" data-required="true()"><span class="option-label active">Yes</span></label>
      </div>
    </fieldset>
  </fieldset>
  <label class="question non-select">
    <span lang="" class="question-label active">Date of onset</span>
    <input type="date" name="/data/exac/exac_onset" data-type-xml="date" data-required="true()"
      data-relevant="/data/exac/exac_yn = 'yes'" data-constraint=". &lt;= today()">
  </label>
  <label class="question note"><span class="question-label active">A note without a node</span></label>
  <label class="question non-select readonly">
    <span class="question-label active">Nights</span>
    <input type="number" name="/data/hosp_nights" data-type-xml="int" data-calculate="../hosp_out - ../hosp_in" readonly>
  </label>
</form>`;

function form() {
    const el = parser.parseFromString(FORM, 'text/html').querySelector('form');
    document.body.append(el);
    return el;
}

describe('Preview tools: annotations (UX pass N8)', () => {
    afterEach(() => {
        document.querySelectorAll('form.or').forEach((f) => f.remove());
    });

    it('shortens node paths to their last step and leaves strings and functions alone', () => {
        expect(shortenPaths("/data/exac/exac_yn = 'yes'")).to.equal(
            "exac_yn = 'yes'"
        );
        expect(shortenPaths('../hosp_out - ../hosp_in')).to.equal(
            'hosp_out - hosp_in'
        );
        expect(
            shortenPaths(". <= today() and selected(/data/a/b, '/data/x')")
        ).to.equal(". <= today() and selected(b, '/data/x')");
        expect(shortenPaths(undefined)).to.equal('');
    });

    it('describes each question from its rendered attributes', () => {
        const el = form();
        const [radio, date, note, calc] = el.querySelectorAll('.question');
        expect(describeQuestion(radio)).to.deep.equal([
            { text: 'exac_yn', kind: 'name' },
            { text: 'select_one', kind: 'type' },
            { text: 'required', kind: 'required' },
        ]);
        expect(describeQuestion(date)).to.deep.equal([
            { text: 'exac_onset', kind: 'name' },
            { text: 'date', kind: 'type' },
            { text: 'required', kind: 'required' },
            { text: "shown if exac_yn = 'yes'", kind: 'relevant' },
            { text: 'constraint: . <= today()', kind: 'constraint' },
        ]);
        expect(describeQuestion(note)).to.deep.equal([]);
        expect(describeQuestion(calc).map((b) => b.text)).to.deep.equal([
            'hosp_nights',
            'integer',
            'calculated',
        ]);
    });

    it('adds one badge row per question after its label, never focusable, and again only where one is missing', () => {
        const el = form();
        addAnnotations(el);
        addAnnotations(el);
        const rows = el.querySelectorAll('.oc-annotations');
        expect(rows.length).to.equal(3);
        expect(rows[0].previousElementSibling.tagName).to.equal('LEGEND');
        expect(
            rows[1].previousElementSibling.classList.contains('question-label')
        ).to.equal(true);
        expect(
            el.querySelectorAll(
                '.oc-annotations [tabindex], .oc-annotations input, .oc-annotations button'
            ).length
        ).to.equal(0);
        expect(
            rows[1].querySelector('.oc-annotation--relevant').textContent
        ).to.equal("shown if exac_yn = 'yes'");
    });

    it('shows the badges only while the form carries the annotate class', () => {
        const el = form();
        init(el, { annotate: '1' }, window);
        expect(el.classList.contains(ANNOTATE_CLASS)).to.equal(true);
        expect(
            getComputedStyle(el.querySelector('.oc-annotations')).display
        ).to.equal('flex');
        setAnnotations(el, false);
        expect(
            getComputedStyle(el.querySelector('.oc-annotations')).display
        ).to.equal('none');
    });

    it('takes the toggle only from the parent window at parent_window_origin, and only when well-formed', () => {
        const parent = {};
        const ok = {
            origin: 'https://sd.example',
            source: parent,
            data: { type: 'oc-preview-annotate', on: true },
        };
        expect(isAnnotateMessage(ok, 'https://sd.example', parent)).to.equal(
            true
        );
        expect(
            isAnnotateMessage(
                { ...ok, origin: 'https://evil.example' },
                'https://sd.example',
                parent
            )
        ).to.equal(false);
        expect(
            isAnnotateMessage(
                { ...ok, source: {} },
                'https://sd.example',
                parent
            )
        ).to.equal(false);
        expect(isAnnotateMessage(ok, undefined, parent)).to.equal(false);
        expect(
            isAnnotateMessage(
                { ...ok, data: { type: 'oc-preview-annotate', on: 'yes' } },
                'https://sd.example',
                parent
            )
        ).to.equal(false);
        expect(
            isAnnotateMessage(
                { ...ok, data: { type: 'other', on: true } },
                'https://sd.example',
                parent
            )
        ).to.equal(false);
    });
});

describe('Preview tools: flags (UX pass N9)', () => {
    afterEach(() => {
        document.querySelectorAll('form.or').forEach((f) => f.remove());
    });

    it('adds one Flag button per question with a node, which posts its name and label and stores nothing', () => {
        const el = form();
        const posted = [];
        addFlagButtons(el, (m) => posted.push(m));
        addFlagButtons(el, (m) => posted.push(m));
        const buttons = el.querySelectorAll('button.oc-flag');
        expect(buttons.length).to.equal(3);
        expect(buttons[1].type).to.equal('button');
        expect(buttons[1].hasAttribute('name')).to.equal(false);
        expect(buttons[1].getAttribute('aria-label')).to.equal(
            'Flag exac_onset for follow-up'
        );
        buttons[1].click();
        expect(posted).to.deep.equal([
            {
                type: 'oc-preview-flag',
                name: 'exac_onset',
                label: 'Date of onset',
            },
        ]);
    });

    it('marks the questions the parent says are flagged, and unmarks the rest', () => {
        const el = form();
        addFlagButtons(el, () => {});
        markFlagged(el, ['exac_yn']);
        const [radio, date] = el.querySelectorAll('.question');
        expect(radio.classList.contains('oc-flagged')).to.equal(true);
        expect(radio.querySelector('.oc-flag').textContent).to.equal(
            '⚑ Flagged'
        );
        expect(date.classList.contains('oc-flagged')).to.equal(false);
        markFlagged(el, []);
        expect(radio.classList.contains('oc-flagged')).to.equal(false);
    });

    it('takes the flagged list only from the parent at parent_window_origin, well-formed', () => {
        const parent = {};
        const ok = {
            origin: 'https://sd.example',
            source: parent,
            data: { type: 'oc-preview-flagged', names: ['exac_yn'] },
        };
        expect(isFlaggedMessage(ok, 'https://sd.example', parent)).to.equal(
            true
        );
        expect(
            isFlaggedMessage(
                { ...ok, origin: 'https://x.example' },
                'https://sd.example',
                parent
            )
        ).to.equal(false);
        expect(
            isFlaggedMessage(
                { ...ok, data: { type: 'oc-preview-flagged', names: [1] } },
                'https://sd.example',
                parent
            )
        ).to.equal(false);
    });

    it('shows no Flag buttons without flag=1 or without a parent origin', () => {
        const el = form();
        init(el, { flag: '1' }, window);
        expect(el.querySelectorAll('.oc-flag').length).to.equal(0);
        const other = form();
        init(other, { parentWindowOrigin: 'https://sd.example' }, window);
        expect(other.querySelectorAll('.oc-flag').length).to.equal(0);
    });
});

describe('Preview tools: OpenClinica forms (UX pass N8, found in the running stack)', () => {
    afterEach(() => {
        document.querySelectorAll('form.or').forEach((f) => f.remove());
    });

    it('drops the discrepancy-note clauses OpenClinica adds to a constraint', () => {
        expect(
            withoutNoteClauses(
                "(. >= 0 and . <= 60) or comment-status(/data/hosp_nights_comment)='new' or comment-status(/data/hosp_nights_comment)='updated' or comment-status(/data/hosp_nights_comment)='closed'"
            )
        ).to.equal('. >= 0 and . <= 60');
        expect(withoutNoteClauses('(a) or (b)')).to.equal('(a) or (b)');
        expect(withoutNoteClauses('. <= today()')).to.equal('. <= today()');
    });

    it('names a select by its control and skips the hidden discrepancy-note fields', () => {
        const el = parser
            .parseFromString(
                `<form class="or">
                  <fieldset class="question simple-select"><fieldset><legend><span class="question-label active">Q</span></legend>
                    <label><input type="radio" name="/data/g/q1" data-name="/data/g/q1" value="yes" data-type-xml="string"></label>
                  </fieldset></fieldset>
                  <label class="question or-appearance-dn"><input type="text" name="/data/g/q1_comment" data-type-xml="string"></label>
                </form>`,
                'text/html'
            )
            .querySelector('form');
        document.body.append(el);
        const [select, note] = el.querySelectorAll('.question');
        expect(describeQuestion(select).map((b) => b.text)).to.deep.equal([
            'q1',
            'select_one',
        ]);
        expect(describeQuestion(note)).to.deep.equal([]);
    });
});
