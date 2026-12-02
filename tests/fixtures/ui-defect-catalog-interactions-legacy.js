// Stateful legacy interaction gaps. Each scenario builds the smallest live
// surface needed to exercise the defect, then runs the same oracle for both
// variants. `bad` changes only the behavior under test.
(() => {
  const node = (tag, text = '') => Object.assign(document.createElement(tag), { textContent: text });
  const button = (text, click) => {
    const control = Object.assign(node('button', text), { type: 'button' });
    control.addEventListener('click', click);
    return control;
  };
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
  const visible = element => element && element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden';

  Object.assign(globalThis.uiDefectStatefulScenarios ??= {}, {
    'UI-008': async (stage, bad) => {
      stage.style.position = 'relative';
      const trigger = button('About retention');
      const tip = node('span', 'Retention counts active people.');
      tip.style.cssText = `position:fixed;top:30px;width:120px;${bad ? 'left:calc(100vw - 20px)' : 'right:20px'};visibility:hidden`;
      trigger.addEventListener('click', () => { tip.style.visibility = 'visible'; });
      stage.replaceChildren(trigger, tip);
      trigger.click();
      await frame();
      const rect = tip.getBoundingClientRect();
      return visible(tip) && rect.left >= 0 && rect.right <= innerWidth;
    },
    'UI-055': (stage, bad) => {
      const toggle = button('Email alerts');
      toggle.setAttribute('role', 'switch');
      toggle.setAttribute('aria-checked', 'false');
      toggle.addEventListener('click', () => {
        const next = toggle.getAttribute('aria-checked') !== 'true';
        toggle.setAttribute('aria-checked', String(next));
        if (bad) toggle.setAttribute('aria-label', next ? 'Disable email alerts' : 'Enable email alerts');
      });
      stage.replaceChildren(toggle);
      const name = toggle.textContent;
      toggle.click();
      return toggle.getAttribute('aria-checked') === 'true' && toggle.textContent === name
        && !/^(disable|no|don't|do not|never|hide)\b/i.test(toggle.getAttribute('aria-label') || toggle.textContent);
    },
    'UI-058': (stage, bad) => {
      const action = button('Send invite');
      action.style.cssText = 'background: rgb(20, 30, 40); transform:none';
      if (!bad) action.addEventListener('pointerover', () => { action.style.background = 'rgb(40, 50, 60)'; });
      if (!bad) action.addEventListener('pointerdown', () => { action.style.transform = 'translateY(1px)'; });
      stage.replaceChildren(action);
      const rest = getComputedStyle(action).backgroundColor;
      action.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
      const hovered = getComputedStyle(action).backgroundColor;
      action.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      const pressed = getComputedStyle(action).transform;
      return hovered !== rest && pressed !== 'none';
    },
    'UI-064': (stage, bad) => {
      const status = node('p');
      const retry = button('Retry', () => {});
      const run = button('Save', () => {
        status.textContent = bad ? 'Error 0x80070005: EACCES' : "You can't edit this file. Ask Priya for access.";
        status.append(retry);
      });
      stage.replaceChildren(run, status);
      run.click();
      return /Priya for access/i.test(status.textContent) && status.contains(retry);
    },
    'UI-065': (stage, bad) => {
      const item = node('div', 'Q3 plan');
      const status = node('div');
      const remove = button('Delete', () => {
        item.remove();
        status.replaceChildren(node('span', 'Deleted Q3 plan'));
        if (!bad) status.append(button('Undo', () => { stage.prepend(item); status.replaceChildren(); }));
      });
      stage.replaceChildren(item, remove, status);
      remove.click();
      const undo = [...status.querySelectorAll('button')].find(control => /undo/i.test(control.textContent));
      if (!undo || !/Q3 plan/i.test(status.textContent)) return false;
      undo.click();
      return stage.contains(item);
    },
    'UI-075': (stage, bad) => {
      const first = node('dialog', 'Invite people');
      const second = node('dialog', 'Choose a role');
      const open = button('Invite', () => first.showModal());
      const next = button('Choose role', () => {
        if (bad) { second.showModal(); } else { first.close(); first.remove(); second.showModal(); }
      });
      first.append(next);
      stage.replaceChildren(open, first, second);
      open.click();
      next.click();
      const dialogs = [...stage.querySelectorAll('dialog')].filter(dialog => dialog.open);
      dialogs.forEach(dialog => dialog.close());
      return dialogs.length <= 1;
    },
    'UI-078': async (stage, bad) => {
      const port = node('div');
      port.style.cssText = 'height:100px;overflow:auto;position:relative';
      const list = node('div');
      for (let index = 0; index < 6; index++) { const row = node('div', `Row ${index}`); row.style.height = '32px'; list.append(row); }
      const footer = node('footer', 'Contact Careers Privacy');
      footer.style.height = '24px';
      port.append(list, footer);
      if (bad) port.addEventListener('scroll', () => { list.append(node('div', 'Loading more')); });
      stage.replaceChildren(port);
      port.scrollTop = port.scrollHeight;
      await frame();
      const before = footer.getBoundingClientRect().top;
      port.dispatchEvent(new Event('scroll'));
      await frame();
      const after = footer.getBoundingClientRect().top;
      return after >= before && footer.getBoundingClientRect().bottom <= port.getBoundingClientRect().bottom + 0.5;
    },
    'UI-086': (stage, bad) => {
      const output = node('output');
      const render = button('Load metrics', () => {
        const values = bad ? ['1234567.8912', '0.04567', '1823904'] : ['$1,234,567.89', '4.6%', '1.82M'];
        output.textContent = values.join(' · ');
      });
      stage.replaceChildren(render, output);
      render.click();
      return !/\d{7,}|\b\d+\.\d{4,}\b|[eE][+-]\d/.test(output.textContent);
    },
    'UI-094': async (stage, bad) => {
      const output = node('output');
      let remaining = 5;
      const draw = () => { output.textContent = `${remaining}s`; };
      const timer = setInterval(() => { if (!bad) remaining -= 1; draw(); }, 20);
      stage.replaceChildren(output);
      draw();
      const before = output.textContent;
      await delay(45);
      clearInterval(timer);
      return Number.parseInt(output.textContent, 10) < Number.parseInt(before, 10);
    },
    'UI-096': async (stage, bad) => {
      const content = node('main', 'Article content');
      const dialog = node('dialog', 'Subscribe');
      let timer;
      if (bad) timer = setTimeout(() => dialog.showModal(), 20);
      stage.replaceChildren(content, dialog);
      await delay(40);
      const blocked = [...stage.querySelectorAll('dialog[open], [aria-modal=true]')].some(visible);
      if (timer) clearTimeout(timer);
      if (dialog.open) dialog.close();
      return !blocked;
    },
    'UI-098': async (stage, bad) => {
      const slide = node('output', 'Free returns');
      const pause = button('Pause', () => { clearInterval(timer); });
      let index = 0;
      let timer;
      const slides = ['Free returns', 'Ships in 2 days', 'Support 24/7'];
      if (bad) timer = setInterval(() => { index = (index + 1) % slides.length; slide.textContent = slides[index]; }, 20);
      stage.replaceChildren(slide, ...(!bad ? [pause] : []));
      await delay(45);
      if (slide.textContent !== slides[0] && !stage.querySelector('button')) return false;
      if (slide.textContent !== slides[0]) { pause.click(); const stopped = slide.textContent; await delay(40); return slide.textContent === stopped; }
      return true;
    },
    'UI-099': (stage, bad) => {
      const listing = node('output', '$29.00');
      const total = node('output');
      const next = button('Continue to checkout', () => { total.textContent = bad ? '$41.75' : listing.textContent; });
      stage.replaceChildren(listing, next, total);
      next.click();
      return total.textContent === listing.textContent;
    },
    'UI-101': (stage, bad) => {
      const page = node('div');
      page.style.cssText = 'height:80px;overflow:auto';
      const modal = node('div');
      modal.style.cssText = 'height:40px;overflow:auto';
      modal.append(node('div', 'A'.repeat(1000)));
      const spacer = node('div');
      spacer.style.height = '300px';
      page.append(modal, spacer);
      stage.replaceChildren(page);
      page.scrollTop = 10;
      modal.scrollTop = modal.scrollHeight;
      if (bad) modal.addEventListener('wheel', () => { page.scrollTop += 20; });
      const before = page.scrollTop;
      modal.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 300 }));
      return page.scrollTop === before;
    },
    'UI-107': (stage, bad) => {
      const one = button('Sort', () => { one.dataset.open = 'true'; if (!bad) two.dataset.open = 'false'; });
      const two = button('Filter', () => { two.dataset.open = 'true'; if (!bad) one.dataset.open = 'false'; });
      const close = event => { if (event.key === 'Escape') { one.dataset.open = 'false'; two.dataset.open = 'false'; } };
      stage.addEventListener('keydown', close);
      stage.replaceChildren(one, two);
      one.click(); two.click();
      const onlyOne = [one, two].filter(control => control.dataset.open === 'true').length === 1;
      stage.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return onlyOne && one.dataset.open !== 'true' && two.dataset.open !== 'true';
    },
    'UI-109': (stage, bad) => {
      const trigger = button('Storage limit');
      const tip = node('div', 'See plans');
      tip.hidden = true;
      trigger.addEventListener('pointerenter', () => { tip.hidden = false; });
      trigger.addEventListener('pointerleave', () => { if (bad) tip.hidden = true; });
      if (!bad) tip.addEventListener('pointerenter', () => { tip.hidden = false; });
      stage.replaceChildren(trigger, tip);
      trigger.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
      trigger.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
      tip.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
      return !tip.hidden;
    },
    'UI-110': (stage, bad) => {
      const fire = button('Upload ten files', () => {
        for (let index = 1; index <= 10; index++) {
          if (bad) stage.append(node('div', `file-${index} uploaded`));
        }
        if (!bad) stage.append(node('div', '10 files uploaded'));
      });
      stage.replaceChildren(fire);
      fire.click();
      return stage.querySelectorAll('div').length <= 3;
    },
    'UI-119': async (stage, bad) => {
      const draft = Object.assign(node('input'), { value: 'Unsaved draft' });
      const dialog = node('dialog', bad ? 'Session expired' : 'Still working?');
      const extend = button('Stay signed in', () => { dialog.close(); });
      if (!bad) dialog.append(extend);
      const timer = setTimeout(() => dialog.showModal(), 20);
      stage.replaceChildren(draft, dialog);
      await delay(40);
      clearTimeout(timer);
      const warning = dialog.open && /signed in|working/i.test(dialog.textContent);
      const actionVisible = visible(extend);
      if (dialog.open) dialog.close();
      return warning && draft.value === 'Unsaved draft' && actionVisible;
    },
    'UI-128': (stage, bad) => {
      const port = node('div');
      port.style.cssText = 'height:80px;overflow:auto';
      const map = node('div', 'Map');
      map.style.cssText = 'height:40px;margin-top:120px';
      port.append(map, node('div', 'More content'));
      if (!bad) map.addEventListener('touchmove', () => { port.scrollTop = 80; });
      stage.replaceChildren(port);
      port.scrollTop = 0;
      map.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true }));
      return port.scrollTop >= 80;
    },
    'UI-135': (stage, bad) => {
      const output = node('output');
      const render = button('Format price', () => { output.textContent = bad ? '€1234.5' : new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(1234.5); });
      stage.replaceChildren(render, output);
      render.click();
      return output.textContent.replace(/[\u00a0\u202f]/g, ' ') === '1.234,50 €';
    },
    'UI-137': (stage, bad) => {
      const country = node('select');
      country.append(...['US', 'GB', 'DE'].map(value => Object.assign(node('option', value), { value })));
      const state = Object.assign(node('input'), { name: 'state', required: true });
      country.addEventListener('change', () => { state.required = bad || country.value === 'US'; });
      stage.replaceChildren(country, state);
      country.value = 'GB'; country.dispatchEvent(new Event('change', { bubbles: true }));
      return !state.required;
    },
    'UI-139': (stage, bad) => {
      const output = node('output');
      const render = button('Show event time', () => { output.textContent = bad ? 'Thursday at 3:00 PM' : new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Tokyo', timeZoneName: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date('2026-12-01T15:00:00Z')); });
      stage.replaceChildren(render, output);
      render.click();
      return /GMT\+9|Japan Standard Time/i.test(output.textContent);
    },
    'UI-145': async (stage, bad) => {
      const image = new Image();
      image.alt = 'Linen throw blanket';
      image.style.cssText = bad ? 'display:block' : 'display:block;width:120px;height:64px;background:#ddd';
      stage.replaceChildren(image);
      image.dispatchEvent(new Event('error'));
      await frame();
      return image.getBoundingClientRect().height >= 64;
    },
    'UI-155': (stage, bad) => {
      const status = node('output');
      const save = button('Save', () => { status.textContent = bad ? 'Operation completed successfully.' : 'Invoice INV-2041 saved. View invoice.'; });
      stage.replaceChildren(save, status);
      save.click();
      return /INV-2041|view invoice/i.test(status.textContent);
    },
    'UI-158': (stage, bad) => {
      const status = node('output');
      const importButton = button('Import', () => { status.textContent = bad ? 'Some items could not be imported.' : 'Invoices 104 and 106 could not be imported.'; });
      stage.replaceChildren(importButton, status);
      importButton.click();
      return /Invoices 104 and 106/i.test(status.textContent);
    },
  });
})();
