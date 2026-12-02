// Stateful controls for catalog recipes that need a form, event handler, or response.
(() => {
  const node = (tag, text) => {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    return element;
  };
  const button = (text, click) => {
    const element = node('button', text);
    element.type = 'button';
    element.addEventListener('click', click);
    return element;
  };
  const input = (type, name, value) => {
    const element = node('input');
    Object.assign(element, { type, name, value });
    return element;
  };
  const send = (element, key) => element.dispatchEvent(new KeyboardEvent('keydown', {
    key, bubbles: true, cancelable: true,
  }));
  let fixtureIdentity = 0;
  const identity = name => `catalog-${name}-${++fixtureIdentity}`;
  const submit = (fields, stage, request) => {
    const form = node('form');
    form.addEventListener('submit', event => {
      event.preventDefault();
      request(Object.fromEntries(new FormData(form)));
    });
    form.append(...fields);
    stage.replaceChildren(form);
    return form;
  };

  Object.assign(globalThis.uiDefectStatefulScenarios ??= {}, {
    'UI-164': async (stage, bad) => {
      const prior = location.href;
      const nav = node('nav');
      const links = ['overview', 'reports', 'billing'].map(route => {
        const link = node('a', route);
        link.href = '#' + route;
        nav.append(link);
        return link;
      });
      const repaint = () => {
        for (const link of links) {
          if (link.hash === (bad ? '#overview' : location.hash)) link.setAttribute('aria-current', 'page');
          else link.removeAttribute('aria-current');
        }
      };
      const expect = route => {
        const current = nav.querySelectorAll('[aria-current="page"]');
        return current.length === 1 && current[0].hash === '#' + route;
      };
      stage.replaceChildren(nav);
      let matched = true;
      try {
        for (const link of links) {
          history.pushState({}, '', link.href);
          repaint();
          matched = expect(link.textContent) && matched;
        }
        const onBack = new Promise(resolve => addEventListener('popstate', () => {
          repaint();
          resolve(expect('reports'));
        }, { once: true }));
        history.back();
        return await onBack && matched;
      } finally { history.replaceState({}, '', prior); }
    },
    'UI-175': (stage, bad) => {
      const popup = node('div');
      popup.id = identity('region-options');
      popup.setAttribute('role', 'listbox');
      popup.hidden = true;
      const options = ['America', 'Europe', 'Pacific'].map((label, index) => {
        const child = node('div', label);
        child.setAttribute('role', 'option');
        child.id = popup.id + '-' + index;
        popup.append(child);
        return child;
      });
      let active = 0;
      const trigger = button('Choose region', () => {
        popup.hidden = false;
        trigger.setAttribute('aria-expanded', 'true');
      });
      trigger.setAttribute('aria-controls', popup.id);
      trigger.setAttribute('aria-haspopup', 'listbox');
      trigger.setAttribute('aria-expanded', 'false');
      const close = () => {
        popup.hidden = true;
        trigger.setAttribute('aria-expanded', 'false');
        trigger.removeAttribute('aria-activedescendant');
        trigger.focus();
      };
      if (!bad) trigger.addEventListener('keydown', event => {
        if (popup.hidden) return;
        if (event.key === 'Enter') { trigger.textContent = options[active].textContent; close(); }
        else if (event.key === 'Escape') close();
        else {
          if (event.key === 'ArrowDown') active = (active + 1) % options.length;
          else active = options.findIndex(option => option.textContent.toLowerCase().startsWith(event.key));
          if (active >= 0) trigger.setAttribute('aria-activedescendant', options[active].id);
        }
      });
      stage.replaceChildren(trigger, popup);
      trigger.click();
      const open = !popup.hidden && trigger.getAttribute('aria-expanded') === 'true';
      send(trigger, 'ArrowDown');
      const moved = trigger.getAttribute('aria-activedescendant') === options[1].id;
      send(trigger, 'Enter');
      const selected = popup.hidden && trigger.textContent === 'Europe';
      trigger.click();
      send(trigger, 'p');
      const typed = trigger.getAttribute('aria-activedescendant') === options[2].id;
      send(trigger, 'Escape');
      return open && moved && selected && typed && popup.hidden && document.activeElement === trigger;
    },
    'UI-177': (stage, bad) => {
      const panel = node('div', 'Details');
      panel.id = identity('expanded-panel');
      panel.hidden = true;
      const toggle = button('Details', () => {
        panel.hidden = !panel.hidden;
        if (!bad) toggle.setAttribute('aria-expanded', String(!panel.hidden));
      });
      toggle.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-controls', panel.id);
      stage.replaceChildren(toggle, panel);
      return [true, false, true].every(expanded => {
        toggle.click();
        const controlled = document.getElementById(toggle.getAttribute('aria-controls'));
        return controlled === panel && !panel.hidden === expanded
          && toggle.getAttribute('aria-expanded') === String(expanded);
      });
    },
    'UI-181': (stage, bad) => {
      const email = input('text', 'email', 'incomplete');
      const name = input('text', 'name', 'Jay');
      const error = node('p', 'Enter a complete email address.');
      error.id = identity('email-error');
      error.hidden = true;
      const form = submit([name, email, error], stage, () => {
        if (!email.value.includes('@')) {
          error.hidden = false;
          const marked = bad ? name : email;
          marked.setAttribute('aria-invalid', 'true');
          marked.setAttribute('aria-describedby', error.id);
        }
      });
      form.requestSubmit();
      return !error.hidden && form.querySelectorAll('input[aria-invalid="true"]').length === 1
        && email.matches('[aria-invalid="true"]')
        && document.getElementById(email.getAttribute('aria-describedby')) === error;
    },
    'UI-182': (stage, bad) => {
      const email = input('text', 'email', 'incomplete');
      const error = node('p', 'Enter an email address with a domain.');
      error.hidden = true;
      error.id = identity('field-message');
      const form = submit([email, error], stage, () => {
        error.hidden = false;
        if (!bad) email.setAttribute('aria-describedby', error.id);
      });
      form.requestSubmit();
      const description = (email.getAttribute('aria-describedby') ?? '').split(/\s+/)
        .map(id => document.getElementById(id)?.textContent).filter(Boolean).join(' ');
      return !error.hidden && description === error.textContent;
    },
    'UI-184': (stage, bad) => {
      const date = input('date', 'date', '');
      const error = node('p');
      const requests = [];
      if (!bad) date.min = '2026-12-01';
      const form = submit([date, error], stage, data => requests.push(data));
      date.addEventListener('invalid', () => { error.textContent = 'Choose December 1 or a later date.'; });
      date.value = '2026-11-30';
      form.requestSubmit();
      if (requests.length || !date.validity.rangeUnderflow || !error.textContent.includes('later')) return false;
      date.value = '2026-12-02';
      form.requestSubmit();
      return requests.length === 1 && requests[0].date === '2026-12-02';
    },
    'UI-185': async (stage, bad) => {
      const email = input('text', 'email', 'jay@');
      const note = input('text', 'note', 'Please follow up');
      const error = node('p');
      const transport = data => Promise.resolve({ ok: data.email.includes('.'), message: 'Invalid email' });
      const form = submit([email, note, error], stage, async data => {
        const reply = await transport(data);
        if (!reply.ok) {
          if (bad) form.reset();
          email.setAttribute('aria-invalid', 'true');
          error.textContent = reply.message;
        }
      });
      email.defaultValue = '';
      note.defaultValue = '';
      form.requestSubmit();
      await Promise.resolve();
      return error.textContent === 'Invalid email' && email.value === 'jay@' && note.value === 'Please follow up'
        && email.matches('[aria-invalid="true"]') && !note.hasAttribute('aria-invalid');
    },
    'UI-187': (stage, bad) => {
      const group = node('div');
      const choices = ['Daily', 'Weekly', 'Monthly'].map(label => button(label, event => {
        if (!bad) for (const option of choices) option.setAttribute('aria-pressed', 'false');
        event.currentTarget.setAttribute('aria-pressed', 'true');
      }));
      choices.forEach(option => { option.setAttribute('aria-pressed', 'false'); group.append(option); });
      stage.replaceChildren(group);
      return choices.every(option => {
        option.click();
        const pressed = group.querySelectorAll('[aria-pressed="true"]');
        return pressed.length === 1 && pressed[0] === option;
      });
    },
    'UI-199': (stage, bad) => {
      const data = [0, null, undefined, 27];
      const cast = value => (bad ? Boolean(value) : value != null) ? String(value) : '—';
      stage.replaceChildren(...data.map(value => node('output', cast(value))));
      return [...stage.children].map(value => value.textContent).join('/') === '0/—/—/27';
    },
    'UI-201': (stage, bad) => {
      const header = node('div');
      header.setAttribute('role', 'columnheader');
      const direction = node('span');
      const values = node('ul');
      let ascending = false;
      const sort = button('Sort amount', () => {
        ascending = !ascending;
        header.setAttribute('aria-sort', ascending ? 'ascending' : 'descending');
        direction.textContent = (bad ? !ascending : ascending) ? '↑' : '↓';
        const order = [10, 1, 2].sort((a, b) => ascending ? a - b : b - a);
        values.replaceChildren(...order.map(value => node('li', value)));
      });
      header.append(sort, direction);
      stage.replaceChildren(header, values);
      return [['ascending', '↑', '1,2,10'], ['descending', '↓', '10,2,1']].every(([state, icon, order]) => {
        sort.click();
        return header.getAttribute('aria-sort') === state && direction.textContent === icon
          && [...values.children].map(row => row.textContent).join(',') === order;
      });
    },
    'UI-202': async (stage, bad) => {
      const full = '1234567890123456';
      const screens = [node('output'), node('output')];
      const response = new Response(JSON.stringify({ payment: bad ? full : '•••• 3456' }));
      const raw = await response.text();
      for (const screen of screens) screen.textContent = JSON.parse(raw).payment;
      stage.replaceChildren(...screens);
      return !raw.includes(full) && !stage.outerHTML.includes(full)
        && screens.every(screen => screen.textContent === '•••• 3456');
    },
    'UI-204': (stage, bad) => {
      const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
      stage.replaceChildren(...[-13.5, 13.5].map(value => node('output', currency.format(bad ? Math.abs(value) : value))));
      return stage.children[0].textContent === '-$13.50' && stage.children[1].textContent === '$13.50';
    },
    'UI-205': (stage, bad) => {
      const duration = value => {
        const hours = Math.floor(value);
        const minutes = Math.round((value - hours) * 60);
        return bad ? `${hours}:${String(minutes).padStart(2, '0')}` : [hours && `${hours} h`, minutes && `${minutes} min`].filter(Boolean).join(' ');
      };
      stage.replaceChildren(...[1.5, 0.25, 2.75].map(value => node('output', duration(value))));
      return [...stage.children].map(child => child.textContent).join('/') === '1 h 30 min/15 min/2 h 45 min';
    },
    'UI-235': (stage, bad) => {
      const limit = 1024;
      const file = input('file', 'attachment', '');
      const hint = node('p', bad ? 'Choose a file' : '1 KB maximum');
      const error = node('p');
      error.setAttribute('role', 'alert');
      const requests = [];
      file.addEventListener('change', () => {
        const selected = file.files[0];
        if (selected.size <= limit || bad) requests.push(selected.name);
        if (selected.size > limit) error.textContent = 'The file exceeds the upload limit.';
      });
      stage.replaceChildren(file, hint, error);
      const before = /1 KB/.test(hint.textContent);
      const choose = size => {
        const selected = new DataTransfer();
        selected.items.add(new File([new Uint8Array(size)], 'report.txt'));
        file.files = selected.files;
        file.dispatchEvent(new Event('change', { bubbles: true }));
      };
      choose(limit + 1);
      if (!before || requests.length || !error.textContent) return false;
      choose(limit);
      return requests.join(',') === 'report.txt';
    },
    'UI-237': (stage, bad) => {
      const picker = node('select');
      picker.multiple = true;
      for (const label of ['Engineering', 'Design', 'Support']) picker.append(new Option(label, label, true, true));
      const control = node('div');
      const close = button('Apply and close', () => {
        picker.hidden = true;
        const options = [...picker.selectedOptions].map(option => option.label);
        control.textContent = bad ? `${options.length} selected` : options.join(', ');
      });
      stage.replaceChildren(control, picker, close);
      close.click();
      return picker.hidden && ['Engineering', 'Design', 'Support'].every(label => control.textContent.includes(label));
    },
    'UI-238': (stage, bad) => {
      const start = input('date', 'start', '2026-12-07');
      const end = input('date', 'end', '2026-12-06');
      const requests = [];
      const form = submit([start, end], stage, data => requests.push(data));
      if (!bad) end.min = start.value;
      form.requestSubmit();
      if (requests.length || end.min !== start.value || !end.validity.rangeUnderflow) return false;
      end.value = start.value;
      form.requestSubmit();
      return requests.length === 1 && requests[0].start === requests[0].end;
    },
    'UI-241': (stage, bad) => {
      const text = input('text', 'summary', '');
      text.maxLength = 140;
      const remaining = node('output');
      const update = () => {
        remaining.value = String(text.maxLength - text.value.length);
        remaining.hidden = bad && text.value.length < text.maxLength;
      };
      text.addEventListener('input', update);
      stage.replaceChildren(text, remaining);
      update();
      const before = !remaining.hidden && Number(remaining.value) === text.maxLength;
      text.value = 'A';
      text.dispatchEvent(new Event('input', { bubbles: true }));
      return before && !remaining.hidden && Number(remaining.value) === text.maxLength - 1;
    },
    'UI-242': (stage, bad) => {
      const fields = Array.from({ length: bad ? 6 : 1 }, () => {
        const field = input('text', 'code', '');
        field.maxLength = bad ? 1 : 6;
        if (!bad) field.autocomplete = 'one-time-code';
        field.addEventListener('paste', event => {
          event.preventDefault();
          field.value = event.clipboardData.getData('text/plain').slice(0, field.maxLength);
        });
        return field;
      });
      stage.replaceChildren(...fields);
      const clipboardData = new DataTransfer();
      clipboardData.setData('text/plain', '482913');
      fields[0].dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }));
      return fields.some(field => field.autocomplete === 'one-time-code')
        && fields.map(field => field.value).join('') === '482913';
    },
  });
})();
