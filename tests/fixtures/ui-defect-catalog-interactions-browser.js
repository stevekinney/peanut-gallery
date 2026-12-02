// Browser-state counterexamples for catalog cards that illustrate an engine feature.
(() => {
  const element = (tag, label = '') => Object.assign(document.createElement(tag), { textContent: label });
  const button = label => Object.assign(element('button', label), { type: 'button' });
  const scrollport = () => {
    const port = element('div');
    port.style.cssText = 'width:240px;max-width:100%;height:120px;overflow:auto';
    return port;
  };
  const spacer = height => {
    const block = element('div');
    block.style.height = height + 'px';
    return block;
  };
  const bounds = node => node.getBoundingClientRect();
  let drawerSpecimen;

  // The runner presses a real Tab between these two functions.
  globalThis.uiDefectNativeTab = {
    prepare(stage, bad) {
      drawerSpecimen = [...stage.childNodes];
      const before = button('Open navigation');
      const drawer = element('aside');
      drawer.append(button('Hidden settings'));
      if (bad) drawer.style.transform = 'translateX(-200vw)';
      else drawer.inert = true;
      const after = button('Next visible control');
      stage.replaceChildren(before, drawer, after);
      before.focus();
      if (document.activeElement !== before) throw new Error('Drawer trigger did not receive focus');
    },
    observe(stage) {
      const passed = document.activeElement === stage.lastElementChild;
      stage.replaceChildren(...drawerSpecimen);
      drawerSpecimen = undefined;
      return passed;
    },
  };

  Object.assign(globalThis.uiDefectStatefulScenarios ??= {}, {
    'UI-168': (stage, bad) => {
      const port = scrollport();
      const header = element('header', 'Application header');
      header.style.cssText = 'position:sticky;top:0;height:34px;background:white;z-index:1';
      const target = element('h4', 'Invoices');
      target.style.scrollMarginTop = bad ? '0px' : '34px';
      const jump = button('Go to invoices');
      jump.addEventListener('click', () => target.scrollIntoView({ block: 'start', behavior: 'instant' }));
      port.append(header, spacer(250), target, spacer(240));
      stage.replaceChildren(jump, port);
      jump.click();
      return port.scrollTop > 0 && bounds(target).top >= bounds(header).bottom - 0.5;
    },
    'UI-173': (stage, bad) => {
      const open = button('Delete project');
      const cancel = button('Cancel');
      const remove = button('Delete');
      const dialog = element('dialog');
      cancel.autofocus = true;
      dialog.append(remove, cancel);
      open.addEventListener('click', () => {
        dialog.showModal();
        if (bad) remove.focus();
      });
      stage.replaceChildren(open, dialog);
      open.focus();
      open.click();
      try {
        return dialog.open && dialog.contains(document.activeElement) && document.activeElement === cancel;
      } finally { dialog.close(); }
    },
    'UI-174': (stage, bad) => {
      const port = scrollport();
      const field = element('input');
      field.setAttribute('aria-label', 'Notes');
      field.style.display = 'block';
      const footer = element('footer', 'Save changes');
      footer.style.cssText = 'height:40px;position:sticky;bottom:0;background:white;z-index:1';
      port.append(spacer(160), field, spacer(bad ? 85 : 20), footer);
      stage.replaceChildren(port);
      port.scrollTop = bad ? 68 : port.scrollHeight;
      field.focus({ preventScroll: true });
      const fieldBox = bounds(field);
      const footerBox = bounds(footer);
      return document.activeElement === field && fieldBox.top >= bounds(port).top
        && fieldBox.bottom <= footerBox.top + 0.5;
    },
    'UI-212': async (stage, bad) => {
      const records = ['02139', '1234567890123456'];
      const exporter = () => new Blob([
        'zip,account\n',
        records.map(value => bad ? String(Number(value)) : `="${value}"`).join(','),
      ], { type: 'text/csv' });
      const exportButton = button('Export CSV');
      const read = new Promise(resolve => exportButton.addEventListener('click', () => resolve(exporter().text()), { once: true }));
      stage.replaceChildren(exportButton);
      exportButton.click();
      const csv = await read;
      return csv.split('\n')[1] === '="02139",="1234567890123456"';
    },
    'UI-217': (stage, bad) => {
      if (!matchMedia('(forced-colors: active)').matches) throw new Error('Forced colors are inactive');
      const field = element('input');
      field.type = 'checkbox';
      field.style.cssText = 'appearance:none;border:1px solid;width:20px;height:20px';
      field.addEventListener('change', () => {
        field.style.backgroundColor = field.checked ? '#267231' : '#267232';
        if (!bad) field.style.borderWidth = field.checked ? '5px' : '1px';
      });
      stage.replaceChildren(field);
      const unchecked = getComputedStyle(field).borderWidth;
      field.click();
      return field.checked && getComputedStyle(field).borderWidth !== unchecked;
    },
    'UI-218': (stage, bad) => {
      if (!matchMedia('(forced-colors: active)').matches) throw new Error('Forced colors are inactive');
      const action = button('Continue');
      action.addEventListener('focus', () => {
        action.style.outline = bad ? 'none' : '2px solid Highlight';
        action.style.boxShadow = '0 0 0 2px #4b6fff';
      });
      stage.replaceChildren(action);
      action.focus();
      const visual = getComputedStyle(action);
      return document.activeElement === action && visual.outlineStyle !== 'none'
        && parseFloat(visual.outlineWidth) >= 2;
    },
    'UI-228': (stage, bad) => {
      const page = element('main', 'Account settings');
      page.style.paddingLeft = '16px';
      const content = element('div', 'Profile');
      page.replaceChildren(content);
      const dialog = element('dialog', 'Edit profile');
      const open = button('Edit');
      open.addEventListener('click', () => {
        page.style.overflow = 'hidden';
        if (bad) page.style.paddingLeft = '31px';
        dialog.showModal();
      });
      stage.replaceChildren(page, open, dialog);
      const left = bounds(content).left;
      open.click();
      try {
        return dialog.open && Math.abs(bounds(content).left - left) <= 0.5;
      } finally { dialog.close(); }
    },
    'UI-229': (stage, bad) => {
      const port = scrollport();
      port.append(spacer(350));
      stage.replaceChildren(port);
      const seize = event => event.preventDefault();
      if (bad) document.addEventListener('wheel', seize, { passive: false });
      try {
        return port.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 40 }));
      } finally { document.removeEventListener('wheel', seize); }
    },
    'UI-231': async (stage, bad) => {
      const before = location.href;
      const list = scrollport();
      const rows = Array.from({ length: 30 }, (_, index) => {
        const row = button('Invoice ' + index);
        row.style.cssText = 'display:block;height:25px';
        list.append(row);
        return row;
      });
      const selected = rows[13];
      stage.replaceChildren(list);
      list.scrollTop = 300;
      const original = list.scrollTop;
      const detail = new URL(before);
      detail.hash = 'invoice-13';
      selected.addEventListener('click', () => {
        history.pushState({}, '', detail);
        list.hidden = true;
      });
      selected.click();
      const back = new Promise(resolve => addEventListener('popstate', () => {
        list.hidden = false;
        list.scrollTop = bad ? 0 : original;
        const visible = bounds(selected).bottom >= bounds(list).top && bounds(selected).top <= bounds(list).bottom;
        resolve(visible && Math.abs(list.scrollTop - original) <= 1);
      }, { once: true }));
      history.back();
      try { return await back; }
      finally { history.replaceState({}, '', before); }
    },
    'UI-240': (stage, bad) => {
      const quantity = element('input');
      Object.assign(quantity, { type: 'number', value: '5' });
      quantity.addEventListener('wheel', event => {
        if (bad) {
          event.preventDefault();
          quantity.stepDown();
        }
      });
      stage.replaceChildren(quantity);
      quantity.focus();
      const scrolled = quantity.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 100 }));
      return scrolled && quantity.value === '5';
    },
    'UI-256': async (stage, bad) => {
      let subscribed = true;
      const token = 'fixture-recipient-42';
      const address = new URL('/unsubscribe?token=' + token, location.href);
      const mail = new Headers({ 'List-Unsubscribe': '<' + address.href + '>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });
      const endpoint = request => {
        if (bad) return Response.redirect(new URL('/sign-in', address).href);
        if (new URL(request.url).searchParams.get('token') !== token) return new Response('Unknown recipient', { status: 404 });
        subscribed = false;
        return new Response('You’re unsubscribed');
      };
      const link = element('a', 'Unsubscribe');
      link.href = address.href;
      const confirmation = element('output');
      stage.replaceChildren(link, confirmation);
      const result = new Promise(resolve => link.addEventListener('click', async event => {
        event.preventDefault();
        const response = endpoint(new Request(link.href, { credentials: 'omit' }));
        confirmation.value = await response.text();
        resolve(response.status === 200 && !response.headers.has('location'));
      }, { once: true }));
      link.click();
      return await result && !subscribed && confirmation.value === 'You’re unsubscribed'
        && mail.get('List-Unsubscribe') === '<' + address.href + '>'
        && mail.get('List-Unsubscribe-Post') === 'List-Unsubscribe=One-Click';
    },
    'UI-259': (stage, bad) => {
      const message = element('output');
      const systemDialog = value => window.alert(value);
      const inlineStatus = value => { message.value = value; };
      const notify = bad ? systemDialog : inlineStatus;
      stage.replaceChildren(message);
      return !/(?<![\w$.])(?:(?:window|globalThis|self)\.)?(?:alert|confirm)\s*\(/.test(notify.toString());
    },
  });
})();
