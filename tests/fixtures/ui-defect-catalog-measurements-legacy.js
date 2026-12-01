(() => {
  const all = (s, q) => [...s.querySelectorAll(q)];
  const text = n => (n?.textContent || '').replace(/\s+/g, ' ').trim();
  const box = n => n?.getBoundingClientRect?.();
  const style = n => n && getComputedStyle(n);
  const visible = n => { const r = box(n); return Boolean(r && r.width && r.height && style(n).visibility !== 'hidden' && style(n).display !== 'none'); };
  const run = (stage, predicate) => Boolean(stage && predicate(stage));
  const centersAligned = nodes => { if (nodes.length < 2) return false; const ys = nodes.map(n => box(n).top + box(n).height / 2); return Math.max(...ys) - Math.min(...ys) <= 2; };
  const rules = {
    'UI-007': s => {
      const badge = s.querySelector('button + span');
      const notifications = s.querySelector('button');
      if (!badge || !notifications) return false;
      const glyphs = document.createRange();
      glyphs.selectNodeContents(badge);
      const count = box(glyphs);
      const bounds = box(badge);
      return count.left >= bounds.left - 0.5 && count.right <= bounds.right + 0.5
        && /\b1284 unread\b/.test(notifications.getAttribute('aria-label') ?? '');
    },
    'UI-013': s => {
      const starts = all(s, 'input').map(input => box(input).left);
      return starts.length === 3 && Math.max(...starts) - Math.min(...starts) <= 1;
    },
    'UI-014': s => run(s, x => !/padding:12px 16px 3px/.test(x.innerHTML) && centersAligned(all(x, '.ux-btn, button, .ux-a').filter(visible))),
    'UI-015': s => {
      const items = all(s, '.ux-box').map(box);
      const gaps = items.slice(1).map((item, index) => item.top - items[index].bottom);
      return gaps.length === 3 && Math.max(...gaps) - Math.min(...gaps) <= 1;
    },
    'UI-016': s => {
      const controls = all(s, '.ux-box button').map(box);
      return controls.length === 2 && Math.abs(controls[0].bottom - controls[1].bottom) <= 1;
    },
    'UI-017': s => {
      const children = all(s, '.ux-box').map(box);
      const lastTop = Math.max(...children.map(box => box.top));
      return children.length === 4 && children.filter(box => Math.abs(box.top - lastTop) <= 1).length > 1;
    },
    'UI-018': s => {
      const labels = all(s, 'label');
      return labels.length === 2 && labels.every(label => {
        const target = label.control;
        const preceding = label.previousElementSibling;
        return target && (!preceding || box(target).top - box(label).bottom < box(label).top - box(preceding).bottom);
      });
    },
    'UI-020': s => {
      const outer = s.firstElementChild;
      const inner = outer?.firstElementChild;
      return Boolean(inner && Math.abs(parseFloat(style(outer).borderTopLeftRadius)
        - parseFloat(style(inner).borderTopLeftRadius) - parseFloat(style(outer).paddingLeft)) <= 1);
    },
    'UI-021': s => run(s, x => /justify-items:center/.test(x.innerHTML)),
    'UI-023': s => run(s, x => !/PLEASE NOTE:/.test(text(x))),
    'UI-024': s => run(s, x => !/font-style:italic/.test(x.innerHTML)),
    'UI-025': s => run(s, x => all(x, 'p').every(n => style(n).textAlign !== 'center')),
    'UI-026': s => run(s, x => /whole team/.test(text(x)) && !/whole<br>team/.test(x.innerHTML)),
    'UI-027': s => run(s, x => !x.querySelector('u') && x.querySelector('.ux-a')),
    'UI-029': s => run(s, x => /system-ui,sans-serif/.test(x.innerHTML)),
    'UI-030': s => run(s, x => !/--/.test(text(x))),
    'UI-032': s => run(s, x => /linear-gradient\(to top/.test(x.innerHTML)),
    'UI-036': s => run(s, x => all(x, '.ux-a').length >= 2),
    'UI-037': s => run(s, x => !/background:#/.test(x.innerHTML)),
    'UI-038': s => run(s, x => !/background:#fff/.test(x.innerHTML)),
    'UI-045': s => run(s, x => Boolean(x.querySelector('input[type="tel"]'))),
    'UI-046': s => run(s, x => Boolean(x.querySelector('fieldset input[type="radio"]'))),
    'UI-048': s => run(s, x => /Create account/.test(text(x)) && !/\bReset\b/.test(text(x))),
    'UI-051': s => run(s, x => Boolean(x.querySelector('.ux-d'))),
    'UI-053': s => run(s, x => Boolean(x.querySelector('.ux-row-link'))),
    'UI-056': s => run(s, x => all(x, '.ux-p').length <= 1),
    'UI-057': s => run(s, x => all(x, '.ux-actions').every(g => !g.firstElementChild?.classList.contains('ux-p'))),
    'UI-060': s => run(s, x => /Delete/.test(text(x))),
    'UI-072': s => {
      const links = all(s, 'a[href]').filter(visible);
      return links.length === 4 && centersAligned(links) && !all(s, 'button[aria-expanded]').some(visible);
    },
    'UI-074': s => {
      const viewport = s.querySelector('.ux-mock');
      const content = viewport?.lastElementChild;
      return Boolean(content && (box(content).top - box(viewport).top) / box(viewport).height <= .25);
    },
    'UI-077': s => {
      const tabs = all(s, '[role="tablist"] [role="tab"]');
      const selected = tabs.filter(tab => tab.getAttribute('aria-selected') === 'true');
      const others = tabs.filter(tab => tab.getAttribute('aria-selected') === 'false');
      return selected.length === 1 && others.length > 0 && others.every(tab => style(tab).fontWeight !== style(selected[0]).fontWeight);
    },
    'UI-080': s => run(s, x => /\d+\s*(?:-|–|to)\s*\d+\s+of\s+\d+/i.test(text(x))),
    'UI-081': s => run(s, x => all(x, 'td, dd, .ux-num').filter(n => /\d/.test(text(n))).every(n => style(n).textAlign === 'right' || style(n).fontVariantNumeric === 'tabular-nums')),
    'UI-083': s => {
      const cells = all(s, 'tbody td:nth-child(2)').map(text);
      return cells.length > 0 && cells.every(value => !/\b(?:0?[1-9]|1[0-2])[\/.-](?:0?[1-9]|1[0-2])[\/.-](?:\d{4}|\d{2})\b/.test(value));
    },
    'UI-084': s => {
      const cells = all(s, 'tbody td');
      const hasBorder = (cell, side) => parseFloat(style(cell)['border' + side + 'Width']) > 0
        && style(cell)['border' + side + 'Style'] !== 'none';
      return cells.length > 0 && !cells.every(cell => ['Top', 'Right', 'Bottom', 'Left'].every(side => hasBorder(cell, side)))
        && cells.every(cell => parseFloat(style(cell).borderTopWidth) <= 1 && parseFloat(style(cell).borderBottomWidth) <= 1);
    },
    'UI-087': s => {
      const axis = s.querySelector(':scope > div > div');
      return axis?.children.length === 2 && Number(axis.lastElementChild.textContent) === 0;
    },
    'UI-088': s => run(s, x => all(x, 'path, circle, [style*="background"]').length <= 8),
    'UI-105': s => {
      const viewport = s.querySelector('.ux-mock');
      const dialog = viewport?.querySelector('.ux-dialog');
      const action = dialog?.querySelector('button');
      return Boolean(action && box(dialog).top >= box(viewport).top - 1
        && box(dialog).bottom <= box(viewport).bottom + 1 && box(action).bottom <= box(viewport).bottom);
    },
    'UI-113': s => {
      const images = all(s, 'img');
      return images.length > 0 && images.every(image => image.alt.trim()
        && !/\.(png|jpe?g|gif|webp|avif|svg)$|^(IMG|DSC|PXL|image|screenshot)[-_ ]?\d+/i.test(image.alt));
    },
    'UI-121': s => {
      const rows = all(s, '.ux-phone > div').filter(row => row.childElementCount > 0);
      return rows.length === 4 && rows.every(row => {
        const action = row.querySelector('button');
        return visible(action) && Number(style(action).opacity) > 0 && style(action).pointerEvents !== 'none'
          && Math.min(box(action).width, box(action).height) >= 24;
      });
    },
    'UI-123': s => {
      const phone = s.querySelector('.ux-phone');
      const action = phone?.querySelector('button');
      const toolbar = phone?.lastElementChild;
      return Boolean(action && toolbar && box(action).bottom <= box(toolbar).top);
    },
    'UI-125': s => {
      const inputs = all(s, 'input[type="email"], input[type="password"]');
      return inputs.length === 2 && inputs.every(input => parseFloat(style(input).fontSize) >= 16);
    },
    'UI-129': s => run(s, x => /type="email"|autocapitalize="none"|spellcheck="false"/.test(x.innerHTML) && !/Capitalized and|corrected/i.test(text(x))),
    'UI-130': s => run(s, x => /Weeknight pasta/.test(text(x))),
    'UI-141': s => run(s, x => !/Playing with sound/i.test(text(x)) && /CC/.test(text(x))),
    'UI-144': s => run(s, x => !/filter:blur|transform:scale/.test(x.innerHTML)),
    'UI-147': s => run(s, x => /aspect-ratio:1/.test(x.innerHTML)),
    'UI-149': s => run(s, x => /height:70px/.test(x.innerHTML)),
    'UI-154': s => run(s, x => /Pay \$48\.00 and place order/.test(text(x))),
    'UI-159': s => run(s, x => !/\{\{[^}]+\}\}|undefined|NaN/.test(text(x))),
    'UI-127': s => run(s, x => /padding:6px 0 16px/.test(x.innerHTML) || /safe-area-inset-bottom/.test(x.innerHTML)),
    'UI-132': s => run(s, x => !/1 new messages|1 files selected|0 item\(s\)/.test(text(x))),
    'UI-136': s => run(s, x => !/🇦|🇧|🇨|🇩|🇪|🇫|🇬|🇭|🇮|🇯|🇰|🇱|🇲|🇳|🇴|🇵|🇶|🇷|🇸|🇹|🇺|🇻|🇼|🇽|🇾|🇿/.test(text(x)) && /Deutsch|Español|Português/.test(text(x))),
    'UI-143': s => run(s, x => !/filter:\s*invert|invert\(/i.test(s.innerHTML)),
    'UI-146': s => run(s, x => /We cut build times in half/.test(text(x))),
    'UI-156': s => run(s, x => !/!!!|Woohoo/i.test(text(x))),
  };
  globalThis.uiDefectLegacyMeasurements = rules;
})();
