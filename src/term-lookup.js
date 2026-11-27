import { findLexiconTerms, loadLexicon } from './lexicon.js';

export function initializeTermLookup(getResult) {
    const panel = document.getElementById('term-lookup');
    const form = panel.querySelector('form');
    const input = form.elements.term;
    const suggestions = panel.querySelector('.term-suggestions');
    const output = panel.querySelector('output');
    let revision = 0;

    function display(term, lexicon) {
        const entry = Object.hasOwn(lexicon.entries, term) && lexicon.entries[term];
        if (!entry) {
            output.textContent = '索引未收录这个写法，可试用繁体词形。';
            return;
        }
        const candidates = [];
        for (const [field, label] of [['sa', '梵'], ['bo', '藏']]) {
            for (const [word, count] of entry[field] || []) {
                candidates.push(`${label}文 ${word}（${count} 次）`);
            }
        }
        output.textContent = [
            `${term}（词条共 ${entry.n} 次）`, ...candidates,
            `词条所见经号：${(entry.src || []).join('、') || '未记录'}`
        ].join('\n');
    }

    async function refresh(term) {
        const id = ++revision;
        output.textContent = '读取索引中…';
        try {
            const lexicon = await loadLexicon();
            if (id !== revision) return;
            if (term) {
                display(term, lexicon);
                return;
            }
            suggestions.replaceChildren();
            const result = getResult();
            const passages = result ? [...Object.values(result.witnesses), result.text] : [];
            for (const entry of findLexiconTerms(passages.join('\n'), lexicon)) {
                const button = document.createElement('button');
                button.type = 'button';
                button.textContent = entry.term;
                button.onclick = () => { input.value = entry.term; display(entry.term, lexicon); };
                suggestions.append(button);
            }
            output.textContent = '';
        } catch {
            if (id === revision) output.textContent = '索引读取失败，请重新查询。';
        }
    }

    form.addEventListener('submit', event => {
        event.preventDefault();
        refresh(input.value.trim());
    });
    panel.addEventListener('toggle', () => {
        if (panel.open) refresh(input.value.trim());
    });
    return () => {
        revision++;
        input.value = '';
        suggestions.replaceChildren();
        output.textContent = '';
        if (panel.open) refresh('');
    };
}
