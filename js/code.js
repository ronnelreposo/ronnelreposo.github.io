const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function highlight(line) {
  const i = line.indexOf('//');
  const code = i >= 0 ? line.slice(0, i) : line;
  const comment = i >= 0 ? `<span class="c">${esc(line.slice(i))}</span>` : '';
  return esc(code)
    .replace(/\b(for|const|of|if|new)\b/g, '<span class="k">$1</span>')
    .replace(/\b(Map|EntityId)\b/g, '<span class="t">$1</span>')
    .replace(/\.(map|get|set)\b/g, '.<span class="f">$1</span>')
    + comment;
}

// Renders a partially typed snippet; marked lines get a highlight band.
export function renderCode(text, mark = [], markClass = 'hot', caret = false) {
  const lines = text.split('\n');
  return lines.map((l, k) => {
    let h = highlight(l);
    if (caret && k === lines.length - 1) h += '<span class="caret"></span>';
    return mark.includes(k) ? `<span class="${markClass}">${h || ' '}</span>` : h;
  }).join('\n');
}

// Writes to the DOM only when the text actually changes.
export function writer(el) {
  let last = null;
  return value => { if (value !== last) { el.innerHTML = value; last = value; } };
}
