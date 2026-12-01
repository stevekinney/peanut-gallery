(() => {
  const select = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const byId = id => document.getElementById(id);
  const box = node => node.getBoundingClientRect();
  const visible = node => node !== null && box(node).width > 0 && box(node).height > 0
    && getComputedStyle(node).visibility === 'visible';
  const text = node => node.textContent.trim();
  const list = selector => all(selector).map(text);
  const center = node => box(node).top + box(node).height / 2;
  const inset = node => box(node.firstElementChild).left - box(node).left;

  return {
    'distorted-image': () => {
      const image = byId('photo');
      return image.naturalWidth > 0 && Math.abs(box(image).width / box(image).height
        - image.naturalWidth / image.naturalHeight) < 0.01;
    },
    'badge-covers-title': () => box(byId('title')).right <= box(byId('badge')).left,
    'colliding-text-lines': () => {
      const lines = byId('lines');
      const range = document.createRange();
      range.selectNodeContents(lines.firstChild);
      const first = range.getBoundingClientRect();
      range.selectNodeContents(lines.lastChild);
      return first.bottom <= range.getBoundingClientRect().top;
    },
    'orphan-metadata': () => {
      const detail = box(byId('detail'));
      return detail.top - box(byId('first')).bottom < box(byId('next')).top - detail.bottom;
    },
    'inconsistent-card-insets': () => Math.abs(inset(byId('a')) - inset(byId('b'))) <= 1,
    'table-header-offset': () => Math.abs(box(byId('heading')).left - box(byId('cell')).left) <= 1,
    'mixed-control-misalignment': () => Math.abs(center(byId('a')) - center(byId('b'))) <= 1,
    'essential-heading-ellipsis': () => {
      const title = byId('title');
      return title.scrollWidth <= title.clientWidth && title.scrollHeight <= title.clientHeight;
    },
    'detached-amount-unit': () => {
      const [amount, unit] = all('#amount span');
      return Math.abs(box(amount).top - box(unit).top) <= 1;
    },
    'collapsed-decorative-icon': () => box(select('svg')).width === 24,

    'ambiguous-links': () => {
      const links = all('nav a');
      return links.length === 2 && links[0].href !== links[1].href && text(links[0]) !== text(links[1]);
    },
    'unannounced-new-tab': () => byId('link').target === '_blank' && /new tab/i.test(text(byId('link'))),
    'wrong-current-page': () => text(select('[aria-current=page]')) === text(select('h1')),
    'breadcrumb-drops-parent': () => list('nav a, nav [aria-current]').join('/') === 'Home/Settings/Billing',
    'skip-link-misses-main': () => {
      byId('skip').click();
      return document.activeElement === byId('content');
    },
    'positive-tabindex-reorders': () => {
      if (!['first', 'second'].includes(document.activeElement.id)) throw Error('Tab did not reach either control');
      return document.activeElement.id === 'first';
    },
    'nested-interactive-controls': () => all('a, button').length === 2 && !select('a button'),
    'stale-expanded-state': () => byId('toggle').getAttribute('aria-expanded') === String(visible(byId('details'))),
    'dangling-disclosure-target': () => {
      const target = byId(byId('toggle').getAttribute('aria-controls'));
      return target !== null && text(target) === 'Activity';
    },
    'placeholder-navigation': () => new URL(byId('link').href).pathname === '/reports',

    'hint-vanishes-on-input': () => {
      const field = byId('field');
      field.value = '123';
      const hint = byId('hint');
      return visible(hint) && field.getAttribute('aria-describedby') === hint.id;
    },
    'required-only-in-copy': () => byId('field').validity.valueMissing,
    'wrong-pin-keyboard': () => byId('field').inputMode === 'numeric',
    'auxiliary-button-submits': () => {
      byId('aux').click();
      return replay.submits === 0;
    },
    'preselected-optional-consent': () => !select('input').checked,
    'ungrouped-radio-question': () => all('fieldset input[type=radio]').length === 2
      && text(select('fieldset legend')) === 'Delivery method',
    'password-paste-blocked': () => {
      const clipboardData = new DataTransfer();
      clipboardData.setData('text/plain', 'example-password');
      return byId('field').dispatchEvent(new ClipboardEvent('paste', { clipboardData, cancelable: true, bubbles: true }));
    },
    'wrong-field-marked-invalid': () => byId('email').getAttribute('aria-invalid') === 'true'
      && byId('name').getAttribute('aria-invalid') !== 'true',
    'email-autofill-disabled': () => byId('field').autocomplete === 'email',
    'past-date-accepted': () => {
      const field = byId('field');
      field.value = '2026-12-31';
      return field.value === '2026-12-31' && field.validity.rangeUnderflow;
    },

    'empty-state-dead-end': () => {
      const next = byId('next');
      if (!visible(next)) return false;
      next.click();
      return visible(byId('invoice'));
    },
    'impossible-progress': () => {
      const progress = select('[role=progressbar]');
      const [minimum, current, maximum] = ['aria-valuemin', 'aria-valuenow', 'aria-valuemax']
        .map(attribute => Number(progress.getAttribute(attribute)));
      return maximum > minimum && current >= minimum && current <= maximum;
    },
    'success-without-live-status': () => {
      byId('save').click();
      const status = byId('status');
      return text(status) === 'Saved' && status.matches('[role=status], [aria-live=polite]');
    },
    'unresolved-error-disappears': () => {
      byId('continue').click();
      return visible(byId('error'));
    },
    'duplicate-pending-submit': () => {
      const pay = byId('pay');
      pay.click();
      if (replay.requests !== 1) throw Error('The first action did not start exactly one request');
      pay.click();
      return replay.requests === 1;
    },
    'stale-search-wins': async () => {
      byId('old').click();
      byId('new').click();
      replay.resolve('AB');
      await Promise.resolve();
      if (byId('result').value !== 'AB results') throw Error('The newest response never rendered');
      replay.resolve('A');
      await Promise.resolve();
      return byId('result').value === 'AB results';
    },
    'unsaved-navigation-discards': () => {
      byId('draft').value = 'Edited title';
      byId('leave').click();
      return byId('draft').value === 'Edited title' && visible(byId('confirmation'));
    },
    'undo-restores-wrong-record': () => {
      byId('remove').click();
      if (list('li').join() !== 'Quarterly report') throw Error('The requested record was not removed');
      byId('undo').click();
      return list('li').join() === 'Quarterly report,Invoices';
    },
    'failed-save-leaves-success': async () => {
      byId('save').click();
      replay.reject();
      await Promise.resolve();
      return /^Save failed/.test(text(byId('status')));
    },
    'zero-rendered-as-missing': () => text(select('dd')) === '0',

    'incompatible-units': () => {
      const [hours, minutes] = list('dd');
      return hours.endsWith(' hours') && minutes.endsWith(' minutes')
        && parseFloat(hours) * 60 === parseFloat(minutes);
    },
    'lexicographic-number-sort': () => {
      byId('sort').click();
      return list('li').join() === '2,10,25';
    },
    'sort-indicator-lies': () => {
      const [first, second] = list('td').map(Number);
      return select('th').getAttribute('aria-sort') === (first < second ? 'ascending' : 'descending');
    },
    'multiple-single-selections': () => all('[role=radiogroup] [role=radio][aria-checked=true]').length === 1,
    'mask-reveals-full-number': () => /^[• ]+4921$/.test(text(byId('account'))),
    'stale-filter-count': () => {
      byId('filter').click();
      if (list('li').join() !== 'Unpaid invoice') throw Error('The filtered result never rendered');
      return parseInt(text(byId('count')), 10) === all('li').length;
    },
    'color-only-result-status': () => /Payment failed/.test(text(byId('state'))),
    'data-table-headers-are-cells': () => all('th[scope=col]').length === 2
      && all('th[scope=row]').length === 1 && text(select('th[scope=row]')) === 'April',
    'percentage-without-base': () => {
      const figures = text(byId('percent')).match(/(\d+)%.*\((\d+) of (\d+) records\)/);
      return figures !== null && Number(figures[1]) * Number(figures[3]) === Number(figures[2]) * 100;
    },
    'negative-amount-loses-sign': () => /^[−-]\$25\.00$/.test(text(select('dd'))),
    'translated-action-clips': () => {
      const action = byId('action');
      return action.scrollWidth <= action.clientWidth && box(action).right <= box(action.parentElement).right;
    },
    'checkbox-label-is-inert': () => {
      byId('caption').click();
      return byId('field').checked;
    },
    'validation-interrupts-typing': () => {
      const field = byId('field');
      field.focus();
      field.value = 'billing@';
      field.dispatchEvent(new Event('input', { bubbles: true }));
      const interrupts = visible(byId('error'));
      field.blur();
      if (!visible(byId('error'))) throw Error('Invalid input never receives feedback');
      return !interrupts;
    },
    'late-image-shifts-content': async () => {
      const before = box(byId('below')).top;
      await replay.load();
      const image = byId('image');
      if (image.naturalHeight !== 60 || !visible(image)) throw Error('The image never rendered');
      return Math.abs(box(byId('below')).top - before) <= 1;
    },
    'slow-widget-blocks-page': () => {
      const action = byId('download');
      if (byId('chart').parentElement.getAttribute('aria-busy') !== 'true') throw Error('No pending state');
      action.click();
      const workedWhilePending = byId('result').value === 'Invoice download requested';
      replay.finish();
      action.click();
      if (!byId('result').value) throw Error('Download never worked');
      return workedWhilePending;
    },
    'disabled-action-no-reason': () => {
      const action = byId('send');
      const reason = byId(action.getAttribute('aria-describedby'));
      return action.disabled && visible(reason) && /enter an email/i.test(text(reason));
    },
    'pointer-only-button': () => byId('result').value === 'Download started',
    'ignores-reduced-motion': () => {
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) throw Error('Reduced motion was not emulated');
      return byId('notice').getAnimations().length === 0;
    },
    'skipped-heading-level': () => all('h1,h2,h3,h4,h5,h6').map(node => node.tagName).join() === 'H1,H2,H3',
    'rtl-uses-physical-edges': () => {
      const container = box(byId('reading'));
      const label = box(byId('label'));
      return label.left >= box(byId('value')).right && Math.abs(container.right - label.right - 14) <= 1;
    },
    'single-name-rejected': () => {
      byId('name').value = 'Sukarno';
      select('button').click();
      return replay.savedName === 'Sukarno';
    },
    'accented-name-sorts-last': () => list('li').join() === 'Alain,Émilie,Zoé',
  };
})()
