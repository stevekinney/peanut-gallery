(() => {
  const all = (stage, selector) => [...stage.querySelectorAll(selector)];
  const text = node => (node?.textContent || '').replace(/\s+/g, ' ').trim();
  const rect = node => node?.getBoundingClientRect?.();
  const css = node => node && getComputedStyle(node);
  const visible = node => {
    const box = rect(node); const computed = css(node);
    return Boolean(box && box.width > 0 && box.height > 0 && computed.display !== 'none' && computed.visibility !== 'hidden');
  };
  const fit = node => {
    const child = rect(node); const parent = rect(node.parentElement);
    return Boolean(child && parent && child.left >= parent.left - 1 && child.right <= parent.right + 1
      && child.top >= parent.top - 1 && child.bottom <= parent.bottom + 1);
  };
  const run = (stage, predicate) => Boolean(stage && predicate(stage));
  const rules = {
    'UI-161': stage => run(stage, s => { const title = s.querySelector('b, h1, h2, h3, h4, h5, h6'); const badge = s.querySelector('.ux-pill, [class*=badge]'); return !badge || !title || rect(title).right <= rect(badge).left || rect(badge).top >= rect(title).bottom; }),
    'UI-162': stage => run(stage, s => { const controls = all(s, '.ux-in, .ux-btn, .ux-a').filter(visible); if (controls.length < 2) return false; const centers = controls.map(node => rect(node).top + rect(node).height / 2); return Math.max(...centers) - Math.min(...centers) <= 2; }),
    'UI-163': stage => run(stage, s => { const icon = s.querySelector('svg, img, i'); return !icon || (fit(icon) && parseFloat(css(icon).width) >= 16); }),
    'UI-165': stage => run(stage, s => { const current = s.querySelector('[aria-current="page"]'); const links = all(s, 'a, .ux-a'); return Boolean(current && links.length >= 2 && /home/i.test(text(links[0])) && /settings/i.test(text(links[1]))); }),
    'UI-166': stage => {
      const link = stage.querySelector('a[href]');
      return Boolean(link && /^https?:$/.test(link.protocol) && link.pathname !== location.pathname);
    },
    'UI-167': stage => {
      const link = stage.querySelector('a[href]');
      return Boolean(link && (link.target !== '_blank' || /new tab/i.test(text(link))));
    },
    'UI-169': stage => {
      const control = stage.querySelector('button');
      if (!control) return false;
      control.focus();
      const bounds = rect(control);
      const parent = rect(control.parentElement);
      const ring = parseFloat(css(control).outlineWidth) + parseFloat(css(control).outlineOffset);
      const clearance = Math.min(bounds.left - parent.left, parent.right - bounds.right,
        bounds.top - parent.top, parent.bottom - bounds.bottom);
      return ring > 0 && (css(control.parentElement).overflow === 'visible' || clearance >= ring);
    },
    'UI-176': stage => {
      const link = stage.querySelector('a[href]');
      const button = stage.querySelector('button');
      return Boolean(link && button && !link.contains(button) && !button.contains(link));
    },
    'UI-178': stage => run(stage, s => all(s, 'label').every(label => { const target = label.htmlFor ? s.querySelector(`#${CSS.escape(label.htmlFor)}`) : label.querySelector('input, select, textarea'); return Boolean(target); })),
    'UI-180': stage => run(stage, s => { const groups = new Map(); all(s, 'input[type="radio"]').forEach(input => groups.set(input.name, input)); return [...groups.values()].every(input => Boolean(input.closest('fieldset')?.querySelector('legend')?.textContent.trim() || input.closest('[role="radiogroup"]')?.getAttribute('aria-label'))); }),
    'UI-183': stage => run(stage, s => !text(s).toLowerCase().includes('autocomplete="off"')),
    'UI-186': stage => run(stage, s => { const input = s.querySelector('input, textarea'); if (!input) return false; const hint = input.getAttribute('aria-describedby') && s.querySelector(`#${CSS.escape(input.getAttribute('aria-describedby'))}`); return Boolean(hint && visible(hint) && !input.getAttribute('placeholder')); }),
    'UI-188': stage => {
      const field = stage.querySelector('input[type=email]');
      return Boolean(field?.labels.length && !field.value && field.required && field.validity.valueMissing);
    },
    'UI-206': stage => {
      const words = new Map();
      for (const span of stage.querySelectorAll('b, strong')) {
        for (const match of span.firstChild.textContent.matchAll(/120|minutes/g)) {
          const range = document.createRange();
          range.setStart(span.firstChild, match.index);
          range.setEnd(span.firstChild, match.index + match[0].length);
          words.set(match[0], rect(range).top);
        }
      }
      return words.size === 2 && Math.abs(words.get('120') - words.get('minutes')) <= 1;
    },
    'UI-207': stage => run(stage, s => { const table = s.querySelector('table'); return Boolean(table && table.querySelectorAll('th').length >= 2 && table.querySelector('th[scope="row"]')); }),
    'UI-208': stage => {
      const header = stage.querySelector('thead th:nth-child(2)');
      const values = all(stage, 'tbody td:nth-child(2)');
      return Boolean(header && values.length && values.every(value => css(value).textAlign === css(header).textAlign));
    },
    'UI-211': stage => {
      const lightness = all(stage, 'i').map(swatch => css(swatch).backgroundColor.match(/\d+/g)
        .slice(0, 3).map(Number).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0));
      return lightness.length >= 5 && lightness.every((value, index) => index === 0 || value < lightness[index - 1]);
    },
    'UI-214': stage => {
      const header = stage.querySelector('.ux-mock > div');
      if (!header?.children.length) return false;
      const original = header.style.fontSize;
      header.style.fontSize = `${parseFloat(css(header).fontSize) * 2}px`;
      try {
        const container = rect(header);
        return [...header.children].every(item => rect(item).bottom <= container.bottom + 1);
      } finally { header.style.fontSize = original; }
    },
    'UI-215': stage => run(stage, s => !/font-size:\s*(?:[0-9]|1[0-2])px/i.test(text(s))),
    'UI-216': stage => run(stage, s => !/user-scalable\s*=\s*no|maximum-scale\s*=\s*1(?:\.0)?/i.test(text(s))),
    'UI-219': stage => run(stage, s => all(s, '.ux-btn, button, [role="button"]').every(node => node.scrollWidth <= node.clientWidth + 1)),
    'UI-220': stage => run(stage, s => !/please rotate/i.test(text(s))),
    'UI-221': stage => {
      const page = stage.querySelector('.ux-phone');
      const table = page?.querySelector('table');
      return Boolean(table && page.scrollWidth <= page.clientWidth + 1
        && [...page.querySelectorAll('span')].every(text => rect(text).right <= rect(page).right + 1));
    },
    'UI-222': stage => css(stage.querySelector('input[type=date]'))?.colorScheme === 'dark',
    'UI-223': stage => run(stage, s => !all(s, '[style*="height"]').some(node => css(node).overflow === 'hidden' && node.scrollHeight > node.clientHeight + 1)),
    'UI-225': stage => {
      const container = stage.querySelector('.ux-mock');
      const scrollport = [container, ...container.children].find(node => css(node).overflowY === 'auto');
      const fixed = stage.querySelector('.ux-pill');
      if (!scrollport || !fixed) return false;
      scrollport.scrollTop = 0;
      const top = rect(fixed).top;
      scrollport.scrollTop = 50;
      return scrollport.scrollTop > 0 && Math.abs(rect(fixed).top - top) <= 1;
    },
    'UI-226': stage => {
      const samples = all(stage, '.ux-col > div');
      const [short, long] = samples.map(sample => sample.firstElementChild);
      return samples.length === 2 && short && long && Math.abs(rect(short).right - rect(long).right) <= 1;
    },
    'UI-227': stage => {
      const scrollport = stage.querySelector('.ux-mock');
      const header = scrollport.querySelector('[style*="position:sticky"]');
      scrollport.scrollTop = 45;
      return scrollport.scrollTop > 0 && Math.abs(rect(scrollport).top + scrollport.clientTop - rect(header).top) <= 1;
    },
    'UI-233': stage => run(stage, s => all(s, '*').filter(node => /auto|scroll/.test(css(node).overflow + css(node).overflowY)).length <= 1),
    'UI-243': stage => {
      const field = stage.querySelector('input[type=time]');
      if (!field?.labels.length) return false;
      field.value = '14:37';
      return field.validity.valid && field.value === '14:37';
    },
  };
  globalThis.uiDefectMeasurements = rules;
})();
