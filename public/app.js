'use strict';
const $ = (selector) => document.querySelector(selector);
const glyph = (name) => '<svg aria-hidden="true"><use href="assets/icons.svg#' + name + '"/></svg>';
document.querySelectorAll('[data-icon]').forEach((el) => (el.outerHTML = glyph(el.dataset.icon)));

const symbols = {
  'file-text': ['violet', 'نص'],
  'message-circle': ['violet', 'رسالة'],
  link: ['blue', 'رابط'],
  'list-checks': ['green', 'قائمة'],
  mail: ['orange', 'بريد'],
  heart: ['rose', 'مفضلة'],
  quote: ['teal', 'اقتباس'],
};
const badge = (icon) => '<span class="badge ' + symbols[icon][0] + '">' + glyph(icon) + '</span>';
const key = 'hafizati.items.v1';
const modal = $('#modal'),
  panel = $('#panel'),
  menu = $('#menu'),
  search = $('#search');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2);
const valid = (item) =>
  item &&
  typeof item.text === 'string' &&
  item.text.trim() &&
  typeof item.title === 'string' &&
  Object.hasOwn(symbols, item.icon) &&
  Number.isFinite(item.updated) &&
  !Number.isNaN(new Date(item.updated).valueOf());

function starterItems() {
  const minute = 60000;
  return [
    [
      'رسالة ترحيب',
      'أهلاً وسهلاً بك! سعداء بتواصلك معنا، كيف يمكننا مساعدتك اليوم؟',
      'message-circle',
      5,
    ],
    ['رابط مفيد', 'موقع لتعلّم البرمجة باللغة العربية\nhttps://elzero.org', 'link', 28],
    ['قائمة التسوق', 'حليب، خبز، بيض، جبن، زيت زيتون، فواكه وخضروات، قهوة، وعسل.', 'list-checks', 120],
    ['توقيع البريد الإلكتروني', 'مع أطيب التحيات والتقدير،\nفريق خدمة العملاء', 'mail', 260],
    ['دعاء الصباح', 'اللهم إني أسألك علماً نافعاً، ورزقاً طيباً، وعملاً متقبلاً.', 'heart', 1440],
    ['اقتباس ملهم', '«رحلة الألف ميل تبدأ بخطوة واحدة.»\n– لاو تسي', 'quote', 2880],
  ].map(([title, text, icon, age]) => ({
    id: uid(),
    title,
    text,
    icon,
    example: true,
    updated: Date.now() - age * minute,
  }));
}

let items = [],
  revision = null,
  view = 'grid',
  locked = false;
function readItems() {
  const raw = localStorage.getItem(key);
  const data = JSON.parse(raw ?? '[]');
  if (!Array.isArray(data) || !data.every((item) => valid(item) && typeof item.id === 'string'))
    throw Error();
  items = data;
  revision = raw;
}
function warn(message) {
  $('#warning').hidden = false;
  $('#warning').textContent = message;
  $('.privacy').hidden = true;
}
function report(message) {
  if (!modal.open) return toast(message);
  $('#dialogError').hidden = false;
  $('#dialogError').textContent = message;
}
function commit(next) {
  if (locked) return report('تعذّر فتح التخزين المحلي. تحقق من إعدادات المتصفح.');
  try {
    if (revision !== localStorage.getItem(key)) {
      readItems();
      render();
      return report('تغيّرت الحافظة في نافذة أخرى. راجع النصوص وحاول مجددًا.');
    }
    const raw = JSON.stringify(next);
    localStorage.setItem(key, raw);
    items = next;
    revision = raw;
    return true;
  } catch {
    report('تعذر الحفظ. تحقّق من مساحة التخزين ومن السماح للمتصفح بحفظ البيانات.');
    return false;
  }
}
function preference(name, value) {
  try {
    localStorage.setItem('hafizati.' + name, value);
  } catch {}
}
function theme(dark) {
  document.documentElement.classList.toggle('dark', dark);
  $('#theme').innerHTML = glyph(dark ? 'sun' : 'moon');
  $('#theme').title = dark ? 'الوضع الفاتح' : 'الوضع الداكن';
  $('#theme').setAttribute('aria-label', $('#theme').title);
  $('meta[name=theme-color]').content = dark ? '#07112E' : '#F5F7FF';
}
try {
  theme(localStorage.getItem('hafizati.theme') === 'dark');
  if (localStorage.getItem('hafizati.view') === 'list') view = 'list';
  readItems();
  if (revision === null && !commit(starterItems())) warn('لم يتمكن المتصفح من حفظ البيانات على الجهاز.');
} catch {
  locked = true;
  warn('تعذّر قراءة البيانات المحفوظة. أعد فتح الصفحة بعد التحقق من إعدادات التخزين.');
}
window.addEventListener('storage', (e) => {
  if (e.key === key || e.key === null) {
    try {
      readItems();
      render();
    } catch {
      locked = true;
      warn('تعذرت قراءة التغييرات. أعد تحميل الصفحة.');
    }
  }
});
$('#theme').onclick = () => {
  const dark = !document.documentElement.classList.contains('dark');
  theme(dark);
  preference('theme', dark ? 'dark' : 'light');
};

let timer;
function replaceNodes(element, ...nodes) {
  if (typeof element.replaceChildren === 'function') return element.replaceChildren(...nodes);
  element.textContent = '';
  element.append(...nodes);
}
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('visible');
  clearTimeout(timer);
  timer = setTimeout(() => el.classList.remove('visible'), 2600);
}
function show(title, html) {
  hideMenu();
  $('#toast').classList.remove('visible');
  $('#dialogError').hidden = true;
  $('#dialogTitle').textContent = title;
  panel.innerHTML = html;
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  $('#close').focus({ preventScroll: true });
  if ($('#cancel')) $('#cancel').onclick = () => modal.close();
}
$('#close').onclick = () => modal.close();
modal.onclose = () => {
  if (!modal.open) replaceNodes(panel);
};
function finish(message, reset = false) {
  modal.close();
  if (reset) search.value = '';
  render();
  toast(message);
}
const normalize = (str) =>
  str
    .toLocaleLowerCase()
    .normalize('NFKD')
    .replace(/[\u0640\u064b-\u065f\u0670]/g, '')
    .replace(/[ى]/g, 'ي');
const titleOf = (item) =>
  item.title || Array.from(item.text.trim().split('\n')[0]).slice(0, 55).join('');
function age(time) {
  const minutes = Math.floor((Date.now() - time) / 60000);
  if (minutes < 1) return 'الآن';
  if (minutes < 60)
    return minutes === 1
      ? 'منذ دقيقة'
      : minutes === 2
        ? 'منذ دقيقتين'
        : 'منذ ' + minutes + (minutes < 11 ? ' دقائق' : ' دقيقة');
  const hours = Math.floor(minutes / 60);
  if (hours < 24)
    return hours === 1
      ? 'منذ ساعة'
      : hours === 2
        ? 'منذ ساعتين'
        : 'منذ ' + hours + (hours < 11 ? ' ساعات' : ' ساعة');
  if (hours < 48) return 'أمس';
  const days = Math.floor(hours / 24);
  if (days < 7) return days === 2 ? 'منذ يومين' : 'منذ ' + days + ' أيام';
  return new Date(time).toLocaleDateString('ar-EG-u-nu-latn', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}
function render() {
  hideMenu();
  const q = normalize(search.value.trim());
  const results = items
    .filter((item) => !q || normalize(item.title + ' ' + item.text).includes(q))
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.updated - a.updated);
  $('#cards').className = view;
  document
    .querySelectorAll('[data-view]')
    .forEach((el) => el.setAttribute('aria-pressed', String(view === el.dataset.view)));
  $('#count').textContent = results.length;
  $('#clear').hidden = !search.value;
  $('#empty').hidden = !!results.length;
  $('#empty h3').textContent = q ? 'لا توجد نصوص مطابقة' : 'حافظتك فارغة';
  $('#emptyAction').textContent = q ? 'مسح البحث' : 'أضف أول نص';
  $('#emptyAction').onclick = q ? clearSearch : () => edit();
  $('#examples').hidden = !!q || !items.some((item) => item.example);
  replaceNodes($('#cards'), ...results.map(card));
}
function card(item) {
  const el = document.createElement('article');
  el.className = 'card';
  el.innerHTML =
    '<div class="cardHead">' +
    badge(item.icon) +
    '<button class="cardTitle" dir="auto"></button>' +
    (item.pinned ? glyph('pin') : '') +
    '<button class="iconButton more" aria-label="خيارات النص" aria-expanded="false">' +
    glyph('ellipsis') +
    '</button></div>' +
    '<div class="cardBody"><p class="snippet"></p></div>' +
    '<div class="cardFoot"><span class="time">' +
    glyph('clock-3') +
    '<time></time></span>' +
    '<button class="copy">' +
    glyph('copy') +
    'نسخ</button></div>';
  const title = el.querySelector('.cardTitle');
  title.textContent = titleOf(item);
  title.onclick = () => details(item);
  const body = item.text.trim();
  const nextLine = body.indexOf('\n');
  el.querySelector('.snippet').textContent = (
    !item.title && nextLine > 0 && nextLine <= 55 ? body.slice(nextLine + 1).trimStart() : body
  ).slice(0, 600);
  if (item.pinned) el.querySelector('.cardHead>svg').classList.add('pin');
  const time = el.querySelector('time');
  time.dateTime = new Date(item.updated).toISOString();
  time.textContent = age(item.updated);
  time.title = new Date(item.updated).toLocaleString('ar');
  el.querySelector('.copy').onclick = (e) => copy(item, e.currentTarget);
  el.querySelector('.more').onclick = (e) => openMenu(e.currentTarget, item);
  return el;
}
function clearSearch() {
  search.value = '';
  render();
  search.focus();
}
$('#clear').onclick = clearSearch;
search.oninput = render;
document.querySelectorAll('[data-view]').forEach(
  (el) =>
    (el.onclick = () => {
      view = el.dataset.view;
      preference('view', view);
      render();
    }),
);
setInterval(
  () =>
    document.querySelectorAll('time').forEach((el) => (el.textContent = age(Date.parse(el.dateTime)))),
  60000,
);

let anchor;
function hideMenu() {
  if (anchor) anchor.setAttribute('aria-expanded', 'false');
  anchor = null;
  menu.hidden = true;
}
function openMenu(button, item) {
  if (anchor === button) return hideMenu();
  hideMenu();
  anchor = button;
  button.setAttribute('aria-expanded', 'true');
  const actions = [
    ['pencil', 'تعديل', () => edit(item)],
    [
      item.pinned ? 'pin-off' : 'pin',
      item.pinned ? 'إلغاء التثبيت' : 'تثبيت',
      () => {
        if (
          commit(items.map((x) => (x.id === item.id ? { ...x, pinned: !x.pinned, example: false } : x)))
        )
          render();
      },
    ],
    [
      'download',
      'تنزيل TXT',
      () =>
        download(
          item.text,
          titleOf(item)
            .slice(0, 70)
            .replace(/[\\/:*?"<>|]/g, '-') + '.txt',
          'text/plain',
        ),
    ],
    ['trash-2', 'حذف', () => confirmDelete(item)],
  ];
  replaceNodes(menu,
    ...actions.map(([icon, label, action]) => {
      const option = document.createElement('button');
      option.innerHTML = glyph(icon) + label;
      if (icon === 'trash-2') option.className = 'danger';
      option.onclick = () => {
        hideMenu();
        button.focus({ preventScroll: true });
        action();
      };
      return option;
    }),
  );
  menu.hidden = false;
  const box = button.getBoundingClientRect();
  menu.style.left = Math.min(innerWidth - menu.offsetWidth - 10, Math.max(10, box.left)) + 'px';
  menu.style.top =
    (box.bottom + menu.offsetHeight + 10 > innerHeight
      ? Math.max(6, box.top - menu.offsetHeight)
      : box.bottom) + 'px';
  menu.firstElementChild.focus({ preventScroll: true });
}
document.addEventListener('click', (e) => {
  if (!e.target.closest('.more,#menu')) hideMenu();
});
document.addEventListener('keydown', (e) => {
  if (anchor && e.key === 'Escape') {
    anchor.focus();
    hideMenu();
  }
  if (!modal.open && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    search.focus();
  }
});
document.addEventListener('focusin', (e) => {
  if (anchor && !menu.contains(e.target) && e.target !== anchor) hideMenu();
});
window.addEventListener('resize', hideMenu);
window.addEventListener('scroll', hideMenu);

function details(item, manual = false) {
  show(
    titleOf(item),
    (manual ? '<p class="hint">تعذّر النسخ التلقائي. حدّد النص أدناه واختر «نسخ».</p>' : '') +
      '<div dir="auto" class="fullText" tabindex="0"></div><div class="dialogActions"><button class="btn" id="edit">' +
      glyph('pencil') +
      'تعديل</button>' +
      '<button class="btn primary" id="copyFull">' +
      glyph('copy') +
      'نسخ النص</button></div>',
  );
  $('.fullText').textContent = item.text;
  $('#edit').onclick = () => edit(item);
  $('#copyFull').onclick = () => copy(item);
  if (manual) {
    const range = document.createRange();
    range.selectNodeContents($('.fullText'));
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }
}
async function copy(item, button) {
  try {
    await navigator.clipboard.writeText(item.text);
  } catch {
    const area = document.createElement('textarea');
    area.value = item.text;
    area.style.cssText = 'position:fixed;opacity:0;top:0';
    (modal.open ? panel : document.body).append(area);
    area.focus();
    area.select();
    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch {}
    area.remove();
    if (!copied) return details(item, true);
  }
  if (!button) modal.close();
  else {
    button.innerHTML = glyph('check') + 'تم النسخ';
    button.classList.add('done');
    clearTimeout(button.resetTimer);
    button.resetTimer = setTimeout(() => {
      button.innerHTML = glyph('copy') + 'نسخ';
      button.classList.remove('done');
    }, 1700);
  }
  toast('تم نسخ النص إلى الحافظة');
}
const cancel = '<button type="button" class="btn" id="cancel">إلغاء</button>';
function edit(item = null, pasted = '', hint = '', sharedTitle = '', sharedIcon = null) {
  let icon = item?.icon || sharedIcon || (/^https?:\/\//.test(pasted) ? 'link' : 'file-text');
  show(
    item ? 'تعديل النص' : 'نص جديد',
    '<form id="editor">' +
      (hint ? '<p class="hint"></p>' : '') +
      '<label for="name">العنوان <small>(اختياري)</small></label><input class="field" id="name" maxlength="120" placeholder="عنوان قصير للنص" autocomplete="off">' +
      '<label for="content">النص</label><textarea id="content" dir="auto" class="field" rows="5" placeholder="اكتب أو الصق النص هنا…"></textarea>' +
      '<span class="label">الرمز</span><div class="options" role="group" aria-label="رمز النص"></div>' +
      '<div class="dialogActions">' +
      cancel +
      '<button class="btn primary" id="save">' +
      glyph('check') +
      (item ? 'حفظ التعديلات' : 'حفظ النص') +
      '</button></div></form>',
  );
  const content = $('#content');
  $('#name').value = item?.title || sharedTitle;
  content.value = item?.text ?? pasted;
  if (hint) $('.hint').textContent = hint;
  const update = () => {
    $('#save').disabled = !content.value.trim();
    document
      .querySelectorAll('.options button')
      .forEach((option) => option.setAttribute('aria-pressed', String(option.value === icon)));
  };
  for (const [name, [color, label]] of Object.entries(symbols)) {
    const option = document.createElement('button');
    option.type = 'button';
    option.className = 'badge ' + color;
    option.title = label;
    option.value = name;
    option.setAttribute('aria-label', label);
    option.innerHTML = glyph(name);
    option.onclick = () => {
      icon = name;
      update();
    };
    $('.options').append(option);
  }
  content.oninput = update;
  update();
  $('#editor').onsubmit = (e) => {
    e.preventDefault();
    if (!content.value.trim()) return;
    const fresh = {
      id: item?.id || uid(),
      title: $('#name').value.trim(),
      text: content.value,
      icon,
      updated: Date.now(),
      pinned: !!item?.pinned,
    };
    if (item && items.find((x) => x.id === item.id)?.updated !== item.updated)
      return report('تغيّر النص في نافذة أخرى. انسخ تعديلاتك قبل إغلاق النافذة.');
    if (commit([fresh, ...items.filter((x) => x.id !== fresh.id)]))
      finish(item ? 'تم حفظ التعديلات' : 'تم حفظ النص', true);
  };
  if (!pasted) content.focus();
}
$('#add').onclick = () => edit();
$('#paste').onclick = async () => {
  let value;
  try {
    value = await navigator.clipboard.readText();
  } catch {
    return edit(null, '', 'لم يتمكن المتصفح من قراءة الحافظة. الصق النص يدويًا في حقل النص.');
  }
  if (!value.trim()) return edit(null, '', 'لا يوجد نص في الحافظة. يمكنك كتابة نص أو لصقه هنا.');
  edit(null, value);
};
function confirmDelete(item) {
  show(
    item ? 'حذف النص؟' : 'إزالة الأمثلة؟',
    '<p id="question"></p><div class="dialogActions">' +
      cancel +
      '<button id="confirm" class="btn danger">' +
      glyph('trash-2') +
      'حذف</button></div>',
  );
  $('#question').textContent = item
    ? 'سيُحذف «' + titleOf(item) + '» من هذا الجهاز نهائيًا.'
    : 'ستُحذف النصوص التجريبية فقط. ستبقى النصوص التي أضفتها أو عدّلتها أو ثبّتها.';
  $('#confirm').onclick = () => {
    if (item && items.find((x) => x.id === item.id)?.updated !== item.updated)
      return report('تغيّر النص. افتح النص مجددًا لمراجعة التغييرات.');
    if (commit(items.filter((x) => (item ? x.id !== item.id : !x.example))))
      finish(item ? 'تم حذف النص' : 'تمت إزالة الأمثلة', !item);
  };
}
$('#removeExamples').onclick = () => confirmDelete();

function download(data, filename, mime) {
  const url = URL.createObjectURL(new Blob([data], { type: mime + ';charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
$('#settings').onclick = () => {
  show(
    'الإعدادات',
    '<p class="hint">تُحفظ النصوص في هذا المتصفح على جهازك. قد تفقدها عند مسح بيانات الموقع، فاحتفظ بنسخة احتياطية منها.</p>' +
      '<button class="optionButton" id="import">' +
      glyph('upload') +
      'استيراد نصوص أو نسخة احتياطية</button>' +
      '<button class="optionButton" id="export">' +
      glyph('download') +
      'تنزيل نسخة احتياطية</button>' +
      '<p>لنقل نصوص الاختصار، اختر ملفات TXT من مجلد <bdi>iCloud Drive / حافظتي</bdi>. التغييرات هنا لا تتزامن مع المجلد.</p>' +
      '<p>على آيفون، افتح التطبيق في سفاري واختر «مشاركة» ثم «إضافة إلى الشاشة الرئيسية».</p>',
  );
  $('#import').onclick = () => $('#files').click();
  $('#export').disabled = !items.length;
  $('#export').onclick = () =>
    download(
      JSON.stringify({ version: 1, items }),
      'hafizati-' + new Date().toISOString().slice(0, 10) + '.json',
      'application/json',
    );
};
$('#files').onchange = async (e) => {
  const files = Array.from(e.target.files);
  e.target.value = '';
  if (!files.length) return;
  const trigger = $('#import');
  trigger.disabled = true;
  const batch = [];
  try {
    if (files.reduce((sum, file) => sum + file.size, 0) > 8 * 1024 * 1024)
      throw Error('حجم الملفات كبير. اختر عددًا أقل من الملفات.');
    // Count matching copies so backups can restore repeated entries without multiplying them.
    const fingerprint = (row) => JSON.stringify([row.title, row.text, row.icon, !!row.pinned]);
    const copies = new Map();
    const countCopy = (row) => {
      const fingerprintKey = fingerprint(row);
      copies.set(fingerprintKey, (copies.get(fingerprintKey) || 0) + 1);
    };
    items.forEach(countCopy);
    const seen = new Set(items.map((x) => x.text));
    for (const file of files) {
      const content = await file.text();
      let entries;
      if (/\.txt$/i.test(file.name)) {
        if (!content.trim()) continue;
        entries = [
          {
            title: file.name.slice(0, -4),
            text: content,
            updated: file.lastModified || Date.now(),
            icon: 'file-text',
          },
        ];
      } else if (/\.json$/i.test(file.name)) {
        const backup = JSON.parse(content);
        if (backup.version !== 1 || !Array.isArray(backup.items)) throw Error();
        entries = backup.items;
      } else throw Error();
      const remaining = new Map(copies);
      for (const row of entries) {
        if (!valid(row)) throw Error();
        if (/\.txt$/i.test(file.name) && seen.has(row.text)) continue;
        const match = fingerprint(row);
        if (remaining.get(match) > 0) {
          remaining.set(match, remaining.get(match) - 1);
          continue;
        }
        countCopy(row);
        seen.add(row.text);
        batch.push({
          id: uid(),
          title: row.title.slice(0, 120),
          text: row.text,
          icon: row.icon,
          updated: row.updated,
          pinned: !!row.pinned,
          example: row.example === true,
        });
      }
    }
  } catch (err) {
    if (trigger.isConnected)
      report(
        err.message.startsWith('حجم')
          ? err.message
          : 'تعذّرت قراءة الملفات. اختر ملفات TXT أو نسخة JSON من حافظتي.',
      );
    return;
  } finally {
    trigger.disabled = false;
  }
  if (!trigger.isConnected) return;
  if (!batch.length) return report('لم نجد نصوصًا جديدة. تم تجاهل النصوص المكررة والفارغة.');
  show(
    'استيراد النصوص',
    '<p>عدد النصوص الجديدة التي ستُضاف إلى حافظتك هو ' +
      batch.length +
      '. ستبقى نصوصك الحالية كما هي.</p>' +
      '<div class="dialogActions">' +
      cancel +
      '<button class="btn primary" id="confirm">استيراد</button></div>',
  );
  $('#confirm').onclick = () => {
    if (commit([...batch, ...items])) finish('تم استيراد النصوص', true);
  };
};
render();
// Legacy Web Share Target and Android 1.0.1 use GET. A URL is untrusted:
// never write its contents to storage without the user's explicit review.
function handleSharedText() {
  const incoming = document.getElementById('incoming-share');
  const params = new URLSearchParams(incoming ? atob(incoming.content) : location.search);
  incoming?.remove();
  const fields = ['title', 'text', 'url'];
  if (!fields.some((field) => params.has(field))) return;
  // Remove shared text from the address even when it is empty, malformed, or
  // cannot be stored. The reviewed draft remains in the editor on save errors.
  history.replaceState(null, '', incoming ? './' : location.pathname + location.hash);
  if ([...params.keys()].some((field) => !fields.includes(field)) ||
      fields.some((field) => params.getAll(field).length > 1)) {
    return toast('رابط المشاركة غير صالح. أعد مشاركة النص.');
  }
  const sharedUrl = (params.get('url') || '').trim();
  let sharedText = (params.get('text') || '').trim();
  if (sharedUrl && !sharedText.includes(sharedUrl))
    sharedText = sharedText ? sharedText + '\n' + sharedUrl : sharedUrl;
  if (!sharedText) return;
  if (items.some((item) => item.text.trim() === sharedText)) {
    return toast('النص موجود في حافظتك مسبقًا');
  }
  const title = (params.get('title') || '').trim().slice(0, 120);
  edit(
    null,
    sharedText,
    incoming ? 'راجع النص قبل حفظه. لا تشارك كلمات المرور أو الأسرار.' :
    'راجع النص قبل حفظه. قد تمرّ المشاركة القديمة عبر الاستضافة إذا لم يكن التطبيق المحلي مفعّلًا. لا تشارك كلمات المرور أو الأسرار.',
    title === sharedText ? '' : title,
    sharedUrl || /^https?:\/\//.test(sharedText) ? 'link' : 'file-text',
  );
}
handleSharedText();
if ('serviceWorker' in navigator) {
  // Re-read the manifest after takeover to stop advertising obsolete share targets.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    const link = document.querySelector('link[rel="manifest"]');
    if (link && navigator.serviceWorker.controller)
      link.href = './manifest.webmanifest?receiver=10';
  });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
