// Small stateful pages for catalog cards whose examples depict a state without its transition.
(() => {
  const list = document.createElement.bind(document, 'ul');
  const button = (label, onClick) => {
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = label;
    control.addEventListener('click', onClick);
    return control;
  };
  const renderList = (target, values) => {
    target.replaceChildren(...values.map(value => {
      const row = document.createElement('li');
      row.textContent = value;
      return row;
    }));
  };
  const items = target => [...target.children].map(row => row.textContent);
  const field = (name, value) => {
    const control = document.createElement('input');
    control.name = name;
    control.value = value;
    return control;
  };

  Object.assign(globalThis.uiDefectStatefulScenarios ??= {}, {
    'UI-244': (stage, bad) => {
      const results = list();
      const filters = field('category', 'unpaid');
      const search = field('search', 'invioce');
      const render = () => renderList(results, search.value === 'invoice' || filters.value === '' ? ['Invoice'] : []);
      const suggest = button('Search for invoice', () => { search.value = 'invoice'; render(); });
      const clear = button('Clear filters', () => { filters.value = ''; render(); });
      stage.replaceChildren(search, filters, results, ...(!bad ? [suggest, clear] : []));
      render();
      if (results.children.length || !stage.contains(suggest) || !stage.contains(clear)) return false;
      suggest.click();
      const suggested = items(results).includes('Invoice');
      search.value = 'invioce';
      render();
      clear.click();
      return suggested && filters.value === '' && items(results).includes('Invoice');
    },
    'UI-245': async (stage, bad) => {
      const before = location.href;
      const values = { status: 'unpaid', sort: 'amount', page: '2' };
      const route = new URL(before);
      route.search = new URLSearchParams(values);
      const read = address => ({
        status: address.searchParams.get('status') || 'all',
        sort: address.searchParams.get('sort') || 'name',
        page: address.searchParams.get('page') || '1',
      });
      const fields = Object.entries(values).map(([name, value]) => field(name, value));
      const result = list();
      const render = state => {
        for (const control of fields) control.value = state[control.name];
        renderList(result, state.status === 'unpaid' && state.page === '2' ? ['INV-41', 'INV-39'] : ['INV-01']);
      };
      stage.replaceChildren(...fields, result);
      history.replaceState({}, '', bad ? before : route.href);
      render(values);
      const priorResult = items(result).join(',');
      const detail = new URL(before);
      detail.hash = 'invoice';
      history.pushState({}, '', detail);
      const restored = new Promise(resolve => addEventListener('popstate', () => {
        render(read(new URL(location.href)));
        resolve(fields.every(control => control.value === values[control.name])
          && items(result).join(',') === priorResult && location.search === route.search);
      }, { once: true }));
      history.back();
      try { return await restored; }
      finally { history.replaceState({}, '', before); }
    },
    'UI-246': (stage, bad) => {
      const chosen = new Set();
      const status = document.createElement('output');
      const remove = button('Delete', () => {});
      const select = target => { for (const id of target) chosen.add(id); render(); };
      const render = () => {
        status.value = bad ? (chosen.size ? 'Items selected' : '') : `${chosen.size} selected`;
        remove.setAttribute('aria-label', bad ? 'Delete' : `Delete ${chosen.size} selected items`);
      };
      const clear = button('Clear selection', () => { chosen.clear(); render(); });
      const first = button('Select page one rows', () => select([1, 2, 3]));
      const second = button('Select page two rows', () => select([4, 5, 6, 7]));
      stage.replaceChildren(first, second, status, remove, clear);
      first.click();
      second.click();
      const accurate = status.value === '7 selected' && remove.getAttribute('aria-label') === 'Delete 7 selected items';
      clear.click();
      return accurate && status.value === '0 selected';
    },
    'UI-247': (stage, bad) => {
      const status = document.createElement('output');
      const page = field('page', '');
      page.type = 'checkbox';
      const all = button('Select all 1,240 matching records', () => { status.value = '1,240 selected'; });
      page.addEventListener('change', () => {
        status.value = bad ? 'All selected' : '25 on this page selected, 1,240 results';
        all.hidden = bad;
      });
      all.hidden = true;
      stage.replaceChildren(page, status, all);
      page.click();
      if (!status.value.includes('25') || !status.value.includes('1,240') || all.hidden) return false;
      all.click();
      return status.value === '1,240 selected';
    },
    'UI-248': (stage, bad) => {
      const search = field('search', '');
      const results = list();
      const record = 'Acme, Inc.';
      const canonical = value => value.normalize('NFD').replace(/\p{M}|[^\p{L}\p{N}]+/gu, '').toLowerCase();
      search.addEventListener('input', () => {
        const query = search.value;
        const normalized = canonical(query);
        const target = canonical(record);
        const equalOrOneSubstitution = normalized.length === target.length
          && [...normalized].filter((char, index) => char !== target[index]).length <= 1;
        renderList(results, (bad ? query === record : equalOrOneSubstitution) ? [record] : []);
      });
      stage.replaceChildren(search, results);
      return ['ACME, INC.', 'Acme Inc', 'Ácme Inc.', 'Acne, Inc.'].every(query => {
        search.value = query;
        search.dispatchEvent(new Event('input', { bubbles: true }));
        return items(results).includes(record);
      });
    },
    'UI-249': (stage, bad) => {
      const results = list();
      const search = field('search', '');
      search.addEventListener('input', () => {
        renderList(results, search.value === 'migration' ? ['Q3 roadmap'] : []);
        if (!bad && results.firstElementChild) {
          const snippet = document.createElement('mark');
          snippet.textContent = search.value;
          results.firstElementChild.append(' · planning a ', snippet);
        }
      });
      stage.replaceChildren(search, results);
      search.value = 'migration';
      search.dispatchEvent(new Event('input', { bubbles: true }));
      return results.children.length === 1 && results.querySelector('mark')?.textContent === 'migration';
    },
    'UI-250': (stage, bad) => {
      const feed = list();
      const viewport = document.createElement('div');
      viewport.style.cssText = 'height:100px; overflow:auto; overflow-anchor:none';
      const pending = button('1 new item', () => { feed.prepend(incoming); pending.hidden = true; });
      pending.hidden = true;
      const pendingSlot = document.createElement('div');
      pendingSlot.style.height = '32px';
      pendingSlot.append(pending);
      const original = Array.from({ length: 15 }, (_, i) => `Item ${i}`);
      const incoming = document.createElement('li');
      incoming.textContent = 'Incoming item';
      incoming.style.height = '24px';
      renderList(feed, original);
      for (const row of feed.children) row.style.height = '24px';
      viewport.append(feed);
      stage.replaceChildren(viewport, pendingSlot);
      viewport.scrollTop = 100;
      const anchor = feed.children[5];
      const top = anchor.getBoundingClientRect().top;
      const transport = new EventTarget();
      transport.addEventListener('message', () => {
        if (bad) feed.prepend(incoming);
        else pending.hidden = false;
      });
      transport.dispatchEvent(new MessageEvent('message', { data: incoming.textContent }));
      if (Math.abs(anchor.getBoundingClientRect().top - top) > 1 || feed.contains(incoming) || pending.hidden) return false;
      if (!pending.textContent.includes('1')) return false;
      pending.click();
      return feed.firstElementChild === incoming;
    },
    'UI-251': (stage, bad) => {
      const results = list();
      const scrollport = document.createElement('div');
      scrollport.style.cssText = 'height:100px;overflow:auto;overflow-anchor:none';
      const original = Array.from({ length: 15 }, (_, i) => `Item ${i}`);
      renderList(results, original);
      const more = button('Load more', () => {
        const added = document.createElement('li');
        added.tabIndex = -1;
        added.textContent = 'New item';
        results.append(added);
        if (bad) scrollport.scrollTop = 0;
        else added.focus({ preventScroll: true });
      });
      scrollport.append(results, more);
      stage.replaceChildren(scrollport);
      scrollport.scrollTop = scrollport.scrollHeight;
      const before = scrollport.scrollTop;
      more.click();
      return before > 0 && scrollport.scrollTop >= before - 1
        && items(results).slice(0, -1).join(',') === original.join(',')
        && results.lastElementChild.contains(document.activeElement);
    },
    'UI-252': (stage, bad) => {
      const before = location.href;
      const url = new URL(before);
      url.search = 'status=open&sort=name&page=2';
      const filter = field('status', 'open');
      const column = document.createElement('th');
      column.setAttribute('aria-sort', 'ascending');
      const page = button('2', () => {});
      page.setAttribute('aria-current', 'page');
      const rows = list();
      renderList(rows, ['Atlas', 'Beacon', 'Cobalt']);
      const save = button('Save row', () => {
        rows.children[1].textContent = 'Beacon project';
        if (bad) {
          filter.value = 'all';
          column.removeAttribute('aria-sort');
          page.textContent = '1';
          history.replaceState({}, '', before);
        }
      });
      stage.replaceChildren(column, filter, page, rows, save);
      history.replaceState({}, '', url);
      try {
        save.click();
        return filter.value === 'open' && column.getAttribute('aria-sort') === 'ascending'
          && page.matches('[aria-current="page"]') && page.textContent === '2'
          && location.search === url.search && rows.children[1].textContent === 'Beacon project';
      } finally { history.replaceState({}, '', before); }
    },
    'UI-253': (stage, bad) => {
      const search = field('search', 'rep');
      const form = document.createElement('form');
      const suggestion = document.createElement('div');
      suggestion.id = 'catalog-search-suggestion';
      suggestion.textContent = 'Reports';
      const submissions = [];
      search.addEventListener('keydown', event => {
        if (event.key === 'ArrowDown') search.setAttribute('aria-activedescendant', suggestion.id);
        if (event.key === 'Enter') form.requestSubmit();
      });
      form.addEventListener('submit', event => {
        event.preventDefault();
        submissions.push(bad || search.hasAttribute('aria-activedescendant') ? suggestion.textContent : search.value);
      });
      form.append(search, suggestion);
      stage.replaceChildren(form);
      const key = value => search.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true }));
      key('Enter');
      const inactive = !search.hasAttribute('aria-activedescendant');
      key('ArrowDown');
      key('Enter');
      return inactive && submissions.join(',') === 'rep,Reports';
    },
    'UI-255': (stage, bad) => {
      let unread = 12;
      const indicator = document.createElement('span');
      const bell = button('Notifications', () => {});
      const read = button('Mark all read', () => { unread = 0; draw(); });
      const draw = () => {
        indicator.textContent = bad || unread > 9 ? '9+' : String(unread);
        indicator.hidden = !bad && unread === 0;
        bell.setAttribute('aria-label', indicator.hidden ? 'Notifications' : `Notifications: ${indicator.textContent} unread`);
      };
      stage.replaceChildren(bell, indicator, read);
      draw();
      const capped = indicator.textContent === '9+' && !indicator.hidden;
      unread = 3;
      draw();
      const exact = indicator.textContent === '3';
      read.click();
      return capped && exact && indicator.hidden && !bell.getAttribute('aria-label').includes('unread');
    },
    'UI-257': (stage, bad) => {
      const key = 'ui-defect-catalog-ui257-dismissed';
      const prompt = document.createElement('section');
      const draw = () => { prompt.hidden = localStorage.getItem(key) === 'yes'; };
      const decline = button('No thanks', () => { if (!bad) localStorage.setItem(key, 'yes'); prompt.hidden = true; });
      const routes = Array.from({ length: 5 }, (_, index) => button(`Page ${index + 2}`, draw));
      prompt.append('Subscribe to the newsletter?', decline);
      stage.replaceChildren(prompt, ...routes);
      localStorage.removeItem(key);
      try {
        draw();
        if (prompt.hidden) throw new Error('Prompt did not appear initially');
        decline.click();
        return routes.every(route => { route.click(); return prompt.hidden; })
          && localStorage.getItem(key) === 'yes';
      } finally { localStorage.removeItem(key); }
    },
    'UI-258': (stage, bad) => {
      const clock = new EventTarget();
      const error = document.createElement('section');
      error.setAttribute('role', bad ? 'status' : 'alert');
      error.append('Payment method expired. ', button('Update payment method', () => {}));
      stage.replaceChildren(error);
      if (bad) clock.addEventListener('tick', event => { if (event.detail >= 4000) error.remove(); });
      clock.dispatchEvent(new CustomEvent('tick', { detail: 60000 }));
      return stage.contains(error) && Boolean(error.querySelector('button')) && error.getAttribute('role') === 'alert';
    },
    'UI-260': (stage, bad) => {
      const controls = ['marketing', 'security', 'billing'].map(name => {
        const control = field(name, '');
        control.type = 'checkbox';
        control.checked = true;
        return control;
      });
      const rendered = bad ? controls.slice(0, 1) : controls;
      const received = list();
      const sink = new EventTarget();
      sink.addEventListener('message', event => {
        const category = bad ? controls[0] : controls.find(control => control.name === event.data.category);
        if (category.checked) renderList(received, [...items(received), event.data.subject]);
      });
      const reset = button('Reset password', () => sink.dispatchEvent(new MessageEvent('message', {data:{category:'security',subject:'Reset password'}})));
      const fail = button('Fail payment', () => sink.dispatchEvent(new MessageEvent('message', {data:{category:'billing',subject:'Payment failed'}})));
      stage.replaceChildren(...rendered, reset, fail, received);
      controls[0].click();
      reset.click();
      fail.click();
      return rendered.length >= 2 && items(received).join(',') === 'Reset password,Payment failed';
    },
    'UI-261': async (stage, bad) => {
      const clock = new EventTarget();
      const checkout = document.createElement('output');
      let completed = false;
      const offer = document.createElement('dialog');
      offer.textContent = 'Rate the app';
      offer.open = true;
      const finish = button('Finish checkout', () => { completed = true; checkout.value = 'Order placed'; });
      stage.replaceChildren(checkout, finish);
      clock.addEventListener('tick', () => { if (bad || completed) stage.append(offer); });
      clock.dispatchEvent(new Event('tick'));
      const interrupted = stage.contains(offer);
      finish.click();
      clock.dispatchEvent(new Event('tick'));
      return !interrupted && checkout.value === 'Order placed';
    },
    'UI-263': (stage, bad) => {
      const firstLayer = document.createElement('div');
      const clearAnalytics = () => { document.cookie = 'catalog_analytics=; Max-Age=0; Path=/'; };
      const accept = button('Accept all', () => { document.cookie = 'catalog_analytics=1; Path=/'; });
      const reject = button('Reject all', clearAnalytics);
      const settings = button('Manage preferences', () => firstLayer.replaceChildren(reject));
      firstLayer.append(accept, bad ? settings : reject);
      stage.replaceChildren(firstLayer);
      if (!firstLayer.contains(reject) || !firstLayer.contains(accept)) return false;
      const comparable = getComputedStyle(accept).fontSize === getComputedStyle(reject).fontSize
        && Math.abs(accept.getBoundingClientRect().height - reject.getBoundingClientRect().height) <= 1;
      clearAnalytics();
      try {
        accept.click();
        const accepted = document.cookie.split('; ').includes('catalog_analytics=1');
        reject.click();
        return comparable && accepted && !document.cookie.split('; ').some(cookie => cookie.startsWith('catalog_analytics='));
      } finally { clearAnalytics(); }
    },
  });
})();
