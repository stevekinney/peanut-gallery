// Paired probes for the catalog's executable interaction specimens.
// The runner calls each function once with the defect stage and once with the
// corrected stage. A probe must observe a state transition or a browser-owned
// interaction; it must not merely recognize the illustration's class name.
(function installUiDefectInteractions(global) {
  const waitFrame = () => new Promise(resolve => requestAnimationFrame(() => resolve()));

  const focusRing = async stage => {
    const control = stage.querySelector('input, textarea, select, button');
    if (!control) return false;
    const before = getComputedStyle(control);
    const beforeBorder = before.borderColor;
    control.focus();
    await waitFrame();
    const style = getComputedStyle(control);
    return (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0)
      || style.boxShadow !== 'none'
      || style.borderColor !== beforeBorder;
  };

  const emailBlurValidation = async stage => {
    const input = stage.querySelector('input[type=email], input');
    const error = stage.querySelector('[data-err], [role=alert], .ux-err');
    if (!input || !error) return false;
    return error.hidden || getComputedStyle(error).display === 'none';
  };

  const checkboxLabel = async stage => {
    const input = stage.querySelector('input[type=checkbox], input[type=radio]');
    if (!input) return false;
    const before = input.checked;
    const label = input.closest('label') || stage.querySelector(`label[for="${input.id}"]`);
    if (!label) return false;
    label.click();
    await waitFrame();
    return input.checked !== before;
  };

  const payOnce = async stage => {
    const button = stage.querySelector('[data-act="pay-bad"], [data-act="pay-good"]');
    const output = stage.querySelector('[data-out]');
    if (!button || !output) return false;
    button.click();
    await waitFrame();
    const locked = button.disabled || button.getAttribute('aria-disabled') === 'true' || button.getAttribute('aria-busy') === 'true';
    button.click();
    await waitFrame();
    return locked && /locked|processing/i.test(output.textContent);
  };

  const loadImage = async stage => {
    const button = stage.querySelector('[data-act="load"]');
    const image = stage.querySelector('[class*="ux-img"]');
    if (!button || !image) return false;
    const before = image.getBoundingClientRect().height;
    button.click();
    await waitFrame();
    return before > 0 && image.getBoundingClientRect().height > 0;
  };

  const undo = async stage => {
    const remove = stage.querySelector('[data-act="undo-rm"]');
    if (!remove) return false;
    remove.click();
    await waitFrame();
    const undoButton = stage.querySelector('[data-act="undo-undo"]');
    if (!undoButton) return false;
    undoButton.click();
    await waitFrame();
    return /Invoices/.test(stage.textContent) && !/Invoices removed/i.test(stage.textContent);
  };

  const actionOutput = async (stage, action, pattern) => {
    const button = stage.querySelector(`[data-act="${action}"]`);
    const output = stage.querySelector('[data-out], [data-count], [data-err]');
    if (!button || !output) return false;
    const before = output.textContent;
    button.click();
    await waitFrame();
    return output.textContent !== before && (!pattern || pattern.test(output.textContent));
  };

  const helperButtonDoesNotSubmit = async stage => {
    const form = stage.querySelector('form');
    const helper = stage.querySelector('[data-act="aux"]');
    if (!form || !helper) return false;
    let submits = 0;
    form.addEventListener('submit', () => { submits += 1; }, { once: false });
    helper.click();
    await waitFrame();
    return submits === 0;
  };

  const sortOutput = async stage => actionOutput(stage, 'sort-bad', /2.*9.*10.*100|ascending/i);

  const pasteAllowed = async stage => {
    const input = stage.querySelector('input[type=password]');
    if (!input) return false;
    const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: new DataTransfer() });
    input.dispatchEvent(event);
    return !event.defaultPrevented;
  };

  const menuGeometry = async stage => {
    const menu = stage.querySelector('.ux-menu');
    if (!menu) return false;
    const rect = menu.getBoundingClientRect();
    const points = [[rect.left + rect.width / 2, rect.top + rect.height / 2], [rect.left + 2, rect.top + 2]];
    return points.every(([x, y]) => {
      const hit = document.elementFromPoint(x, y);
      return hit && menu.contains(hit);
    });
  };

  const toastClearance = async stage => {
    const toast = stage.querySelector('.ux-toast');
    const button = [...stage.querySelectorAll('button')].find(candidate => /save/i.test(candidate.textContent));
    if (!toast || !button) return false;
    const a = toast.getBoundingClientRect();
    const b = button.getBoundingClientRect();
    return a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
  };

  const recipes = {
    'UI-006': menuGeometry,
    'UI-039': focusRing,
    'UI-049': checkboxLabel,
    'UI-050': emailBlurValidation,
    'UI-059': payOnce,
    'UI-063': loadImage,
    'UI-079': menuGeometry,
    'UI-100': pasteAllowed,
    'UI-103': stage => { const backdrop = stage.querySelector('[data-act="bd-bad"], [data-act="bd-good"]'); if (!backdrop) return false; const draft = stage.querySelector('textarea'); const dialog = stage.querySelector('[data-dlg], .ux-dialog'); const before = draft?.value; backdrop.dispatchEvent(new MouseEvent('click', { bubbles: true })); return Boolean(draft && dialog && draft.value === before && !dialog.hidden); },
    'UI-106': toastClearance,
    'UI-171': async stage => { const open = stage.querySelector('[data-act="dlg-open"]'); const close = stage.querySelector('[data-act="dlg-close-bad"], [data-act="dlg-close-good"]'); const dialog = stage.querySelector('[data-dlg]'); if (!open || !close || !dialog) return false; open.click(); await waitFrame(); close.click(); await waitFrame(); return dialog.hidden && document.activeElement === open; },
    'UI-172': async stage => { const filter = stage.querySelector('[data-act="flt-bad"], [data-act="flt-good"]'); const list = stage.querySelector('[data-list]'); if (!filter || !list) return false; if (filter.getAttribute('aria-pressed') === 'true') { filter.click(); await waitFrame(); } filter.focus(); filter.click(); await waitFrame(); return document.activeElement === filter; },
    'UI-179': async stage => { const helper = [...stage.querySelectorAll('[data-act="aux"]')].find(button => /Formatting tips/i.test(button.textContent)); const output = stage.querySelector('[data-out]'); if (!helper || !output) return false; helper.click(); await waitFrame(); return /Tips:/i.test(output.textContent); },
    'UI-189': async stage => { const button = stage.querySelector('[data-act="race-bad"], [data-act="race-good"]'); const output = stage.querySelector('[data-out]'); if (!button || !output) return false; button.click(); await new Promise(resolve => setTimeout(resolve, 1600)); return /Reports/.test(output.textContent); },
    'UI-190': async stage => { const button = stage.querySelector('[data-act="save-bad"], [data-act="save-good"]'); const output = stage.querySelector('[data-out]'); if (!button || !output) return false; button.click(); await new Promise(resolve => setTimeout(resolve, 1000)); return /couldn.t save/i.test(output.textContent); },
    'UI-191': async stage => { const reset = stage.querySelector('[data-act="undo-reset"]'); if (reset) { reset.click(); await waitFrame(); } return undo(stage); },
    'UI-192': async stage => { const input = stage.querySelector('input[data-orig]'); const button = stage.querySelector('[data-act="leave-bad"], [data-act="leave-good"]'); const output = stage.querySelector('[data-out]'); if (!input || !button || !output) return false; input.value = 'Edited title'; button.click(); await waitFrame(); return input.value === 'Edited title' && /discard|keep editing/i.test(output.textContent); },
    'UI-193': async stage => { const filter = stage.querySelector('[data-act="cnt-bad"], [data-act="cnt-good"]'); const list = stage.querySelector('[data-list]'); const count = stage.querySelector('[data-count]'); if (!filter || !list || !count) return false; if (filter.getAttribute('aria-pressed') === 'true') { filter.click(); await waitFrame(); } filter.click(); await waitFrame(); return /1 result/i.test(count.textContent) && /INV-102/.test(list.textContent); },
    'UI-195': async stage => { const button = stage.querySelector('[data-act="err-bad"], [data-act="err-good"]'); const error = stage.querySelector('[data-err]'); if (!button || !error) return false; button.click(); await waitFrame(); return !error.hidden; },
    'UI-196': async stage => { const button = stage.querySelector('button'); if (!button) return false; button.click(); await waitFrame(); return button.disabled; },
    'UI-200': async stage => { const button = stage.querySelector('[data-act="sort-bad"], [data-act="sort-good"]'); const output = stage.querySelector('[data-out]'); if (!button || !output) return false; button.click(); await waitFrame(); const values = output.textContent.split(',').map(value => Number(value.trim())); return values.every((value, index) => index === 0 || value >= values[index - 1]); },
    'UI-224': menuGeometry,
    'UI-232': stage => { const tip = stage.querySelector('.ux-tip'); if (!tip) return false; const rect = tip.getBoundingClientRect(); const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2); return Boolean(hit && tip.contains(hit)); },
  };

  global.uiDefectInteractions = recipes;
})(globalThis);
