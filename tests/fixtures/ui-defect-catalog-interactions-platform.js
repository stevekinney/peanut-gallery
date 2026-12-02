// Browser-facing controls for catalog illustrations that do not run on their own.
(() => {
  const control = (label, perform) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', perform);
    return button;
  };

  Object.assign(globalThis.uiDefectStatefulScenarios ??= {}, {
    'UI-194': (stage, bad) => {
      const bar = document.createElement('progress');
      bar.max = 10;
      bar.setAttribute('role', 'progressbar');
      bar.setAttribute('aria-valuemax', '10');
      const message = document.createElement('output');
      stage.replaceChildren(bar, message);
      const transfer = new EventTarget();
      transfer.addEventListener('progress', event => {
        const completed = bad ? event.detail : Math.min(event.detail, bar.max);
        bar.value = completed;
        bar.setAttribute('aria-valuenow', String(completed));
        message.value = `${completed} of ${bar.max}`;
      });
      return [1, 5, 10, 12].every(completed => {
        transfer.dispatchEvent(new CustomEvent('progress', { detail: completed }));
        const shown = Number(bar.getAttribute('aria-valuenow'));
        return shown === Math.min(completed, 10) && message.value === `${shown} of 10` && bar.value === shown;
      });
    },
    'UI-197': async (stage, bad) => {
      const indicator = document.createElement('progress');
      const message = document.createElement('output');
      let complete;
      let calls = 0;
      const request = () => {
        ++calls;
        return new Promise(resolve => { complete = resolve; });
      };
      const begin = async () => {
        stage.replaceChildren(indicator, message);
        const response = await request();
        if (!bad || response.ok) indicator.remove();
        if (!response.ok) stage.append(control('Retry', begin));
        message.value = response.ok ? 'Loaded' : 'Request failed';
      };
      const attempt = begin();
      if (!stage.contains(indicator)) throw new Error('The loading state never appeared');
      complete({ ok: false });
      await attempt;
      if (stage.contains(indicator) || message.value !== 'Request failed') return false;
      stage.querySelector('button').click();
      complete({ ok: true });
      await Promise.resolve();
      return calls === 2 && !stage.contains(indicator) && message.value === 'Loaded';
    },
    'UI-198': async (stage, bad) => {
      const label = document.createElement('li');
      label.textContent = 'Draft project';
      const notice = document.createElement('output');
      const title = document.createElement('input');
      title.value = 'Approved project';
      let stored = label.textContent;
      const save = control('Save title', async () => {
        const updated = await Promise.resolve({ title: title.value });
        stored = updated.title;
        if (!bad) label.textContent = updated.title;
        notice.value = 'Name saved';
        notice.dispatchEvent(new Event('change'));
      });
      stage.replaceChildren(label, title, save, notice);
      const result = new Promise(resolve => notice.addEventListener('change', () => {
        resolve(notice.value === 'Name saved' && label.textContent === stored
          && !stage.textContent.includes('Draft project'));
      }, { once: true }));
      save.click();
      return await result;
    },
    'UI-213': (stage, bad) => {
      if (!matchMedia('print').matches) throw new Error('Print media is not active');
      const frame = document.createElement('div');
      frame.id = bad ? 'catalog-print-defect' : 'catalog-print-control';
      frame.innerHTML = '<nav aria-label="Application menu">Home · Settings</nav><main>Receipt for INV-123</main>';
      if (!bad) {
        const rules = document.createElement('style');
        rules.textContent = '@media print { #catalog-print-control nav { display: none; } }';
        frame.prepend(rules);
      }
      stage.replaceChildren(frame);
      const menu = frame.querySelector('nav');
      const content = frame.querySelector('main');
      return menu.getClientRects().length === 0 && content.getClientRects().length > 0
        && content.textContent.includes('INV-123');
    },
    'UI-234': (stage, bad) => {
      const progress = document.createElement('progress');
      progress.max = 100;
      const transport = new EventTarget();
      let started = 0;
      let cancelled = 0;
      let last = 0;
      transport.addEventListener('upload-progress', event => {
        last = event.detail;
        if (!bad) progress.value = last;
      });
      const cancel = control('Cancel upload', () => { ++cancelled; progress.remove(); });
      const upload = control('Upload', () => {
        ++started;
        if (!bad) stage.append(progress, cancel);
      });
      stage.replaceChildren(upload);
      upload.click();
      transport.dispatchEvent(new CustomEvent('upload-progress', { detail: 20 }));
      const first = progress.value;
      transport.dispatchEvent(new CustomEvent('upload-progress', { detail: 60 }));
      if (started !== 1 || progress.getClientRects().length === 0 || first !== 20 || progress.value !== last) return false;
      cancel.click();
      return cancelled === 1 && !stage.contains(progress);
    },
    'UI-236': (stage, bad) => {
      const list = document.createElement('ol');
      for (const label of ['A', 'B', 'C']) {
        const item = document.createElement('li');
        item.append(label);
        list.append(item);
      }
      const status = document.createElement('output');
      status.setAttribute('role', 'status');
      const move = control('Move A down', () => {
        list.children[1].after(list.children[0]);
        status.value = 'A moved to position 2';
      });
      if (!bad) {
        list.children[0].append(move);
        move.focus();
      }
      stage.replaceChildren(list, status);
      const original = [...list.children].map(row => row.firstChild.textContent).join(',');
      if (!stage.contains(move)) return false;
      move.focus();
      if (document.activeElement !== move) return false;
      move.click();
      return original === 'A,B,C' && [...list.children].map(row => row.firstChild.textContent).join(',') === 'B,A,C'
        && status.value === 'A moved to position 2';
    },
    'UI-254': (stage, bad) => {
      const requests = [];
      const APIs = [
        [Notification, 'requestPermission'],
        [navigator.geolocation, 'getCurrentPosition'],
        [navigator.geolocation, 'watchPosition'],
        [navigator.mediaDevices, 'getUserMedia'],
        [PushManager.prototype, 'subscribe'],
      ];
      const restored = [];
      const mount = route => {
        const title = document.createElement('h4');
        title.textContent = route;
        const enable = control('Enable notifications', () => Notification.requestPermission());
        stage.replaceChildren(title, enable);
        if (bad) Notification.requestPermission();
      };
      try {
        for (const [owner, method] of APIs) {
          if (typeof owner?.[method] !== 'function') throw new Error('Missing permission API ' + method);
          const original = Object.getOwnPropertyDescriptor(owner, method);
          Object.defineProperty(owner, method, {
            configurable: true,
            value: () => { requests.push(method); return Promise.resolve('denied'); },
          });
          restored.push(() => original ? Object.defineProperty(owner, method, original) : delete owner[method]);
        }
        for (const route of ['Home', 'Reports', 'Settings']) mount(route);
        const initial = requests.length;
        stage.querySelector('button').click();
        return initial === 0 && requests.join(',') === 'requestPermission';
      } finally { restored.reverse().forEach(restore => restore()); }
    },
    'UI-262': (stage, bad) => {
      const editor = document.createElement('input');
      let saved = '';
      const save = control('Save', () => { saved = editor.value; });
      const guard = event => { if (bad || editor.value !== saved) event.preventDefault(); };
      stage.replaceChildren(editor, save);
      addEventListener('beforeunload', guard);
      const blocks = () => !dispatchEvent(new Event('beforeunload', { cancelable: true }));
      try {
        const untouched = blocks();
        editor.value = 'Edited title';
        const dirty = blocks();
        save.click();
        return !untouched && dirty && !blocks();
      } finally { removeEventListener('beforeunload', guard); }
    },
  });
})();
