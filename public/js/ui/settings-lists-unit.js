/* ============================================================
   الوحدة ٤: القوائم والبيانات المرجعية.
   القوائم مجمّعة بالفئة، والنشط مفصول عن الموقوف، ولكل عنصر عدد السجلات
   التي تستخدمه فعلاً. الإيقاف بدل الحذف؛ والحذف النهائي استثناء مشروط:
   عنصر موقوف، لا سجل يستخدمه، بتأكيد صريح، ويُسجَّل في سجل العمليات.
   الكتابة تمر من SettingsStore بمفتاح lookups وحده، وبرفض إصدار قديم.
   ============================================================ */
const SettingsLists = (() => {
  const CATEGORIES = [
    { id: 'personal', label: 'البيانات الشخصية', icon: '👤', keys: ['genders', 'deaconRanks', 'deaconLadder'] },
    { id: 'registration', label: 'التسجيل والدراسة', icon: '📇', keys: ['schoolYears', 'batchYears', 'registrationSystems', 'statuses', 'statusReasons', 'retryTerms', 'classLetters'] },
    { id: 'curriculum', label: 'المناهج والدراسة', icon: '📚', keys: ['books', 'trainingYears', 'serviceDays'] },
    { id: 'graduation', label: 'التخرج', icon: '🎓', keys: ['graduationNames', 'graduationStatuses'] }
  ];

  /* كل قائمة وأين تُقرأ فعلاً: بهذا يُحسب «الاستخدام» لكل عنصر. */
  const FIELD_MAP = {
    schoolYears: [['students', 'schoolYear'], ['graduates', 'schoolYear']],
    batchYears: [['students', 'batchYear'], ['students', 'studyBatchYear'], ['students', 'classGroup'], ['graduates', 'batchYear']],
    registrationSystems: [['students', 'registrationSystem']],
    statuses: [['students', 'status'], ['graduates', 'status']],
    statusReasons: [['students', 'statusReason']],
    retryTerms: [['students', 'retryTerm']],
    classLetters: [['students', 'classLetter']],
    books: [['students', 'studyBook'], ['students', 'class']],
    trainingYears: [['students', 'trainingYear'], ['students', 'academicYear']],
    genders: [['students', 'gender']],
    deaconRanks: [['students', 'deaconRank']],
    deaconLadder: [['students', 'deaconLadder']],
    graduationNames: [['students', 'graduationName']],
    graduationStatuses: [['students', 'graduationStatus'], ['graduates', 'graduationStatus']]
  };

  const drafts = {};
  let selected = null;

  const settings = () => (typeof AppData !== 'undefined' && AppData.settings) ? AppData.settings : {};
  const esc = value => (typeof Helpers !== 'undefined' ? Helpers.escapeHtml(value) : String(value ?? ''));
  const definitions = () => (typeof LOOKUP_LISTS !== 'undefined' ? LOOKUP_LISTS : []);
  const definition = key => definitions().find(list => list.key === key) || null;

  function records() {
    return {
      students: Array.isArray(AppData?.students) ? AppData.students : [],
      graduates: Array.isArray(AppData?.graduates) ? AppData.graduates : [],
      servants: Array.isArray(AppData?.servants) ? AppData.servants : []
    };
  }

  function references(key, value) {
    const target = String(value ?? '');
    if (!target) return 0;
    let total = 0;
    const all = records();
    (FIELD_MAP[key] || []).forEach(([collection, field]) => {
      (all[collection] || []).forEach(record => {
        if (String(record?.[field] ?? '') === target) total += 1;
      });
    });
    if (key === 'serviceDays') {
      (Array.isArray(settings().termCatalog) ? settings().termCatalog : []).forEach(term => {
        if (String(term?.serviceDay ?? '') === target) total += 1;
      });
    }
    return total;
  }

  function draftFor(key) {
    if (!drafts[key]) {
      const live = SystemConfig.lookup(key);
      drafts[key] = { active: live.active.slice(), retired: live.retired.slice() };
    }
    return drafts[key];
  }
  const isDirty = key => {
    const draft = drafts[key];
    if (!draft) return false;
    const live = SystemConfig.lookup(key);
    return JSON.stringify(draft.active) !== JSON.stringify(live.active)
      || JSON.stringify(draft.retired) !== JSON.stringify(live.retired);
  };

  function retiredStillReferenced() {
    const out = [];
    definitions().forEach(list => {
      const live = SystemConfig.lookup(list.key);
      live.retired.forEach(value => {
        const refs = references(list.key, value);
        if (refs > 0) out.push({ key: list.key, label: list.label, value, refs });
      });
    });
    return out;
  }

  function canEdit() {
    return typeof canEditSystemSettings === 'function' ? canEditSystemSettings() : false;
  }

  function refresh() {
    const host = document.getElementById('settingsListsUnit');
    if (host) { host.innerHTML = render(); return true; }
    if (typeof renderApp === 'function') renderApp();
    return false;
  }

  let _group = '';

  function select(key) {
    selected = key;
    refresh();
  }

  function selectGroup(groupId) {
    _group = String(groupId || '');
    const group = CATEGORIES.find(item => item.id === _group) || CATEGORIES[0];
    const first = group.keys.find(key => definition(key));
    if (first) selected = first;
    refresh();
  }

  /* جدول القوائم في المجموعة: قيم نشطة/موقوفة، وأين تُستخدم، وحالتها، وآخر تعديل */
  function renderGroupSummary(group) {
    const lastEdit = (typeof settings === 'function' ? settings().settingsUpdatedAt : '') || '';
    const rows = group.keys.filter(key => definition(key)).map(key => {
      const live = SystemConfig.lookup(key);
      const refs = live.active.reduce((sum, value) => sum + references(key, value), 0)
        + live.retired.reduce((sum, value) => sum + references(key, value), 0);
      const state = live.retired.length
        ? (refs ? '<span class="badge badge-warning">تحتاج مراجعة</span>' : '<span class="badge badge-info">فيها موقوف</span>')
        : '<span class="badge badge-success">مضبوطة</span>';
      return `<tr>
        <td style="font-weight:600">${esc(live.label || key)}</td>
        <td>${esc(ArCount.number(live.active.length))}</td>
        <td>${esc(ArCount.number(live.retired.length))}</td>
        <td>${esc(ArCount.label(refs, 'record'))}</td>
        <td>${state}</td>
        <td>${esc(lastEdit ? (typeof Helpers !== 'undefined' && Helpers.formatDateTime ? Helpers.formatDateTime(lastEdit) : String(lastEdit).slice(0, 10)) : '—')}</td>
        <td style="width:1%"><button type="button" class="btn btn-ghost btn-sm" onclick="SettingsLists.select('${esc(key)}')">فتح</button></td>
      </tr>`;
    }).join('');
    return `<div class="card mb-2">
      <div class="card-title">${esc(group.label)} — القوائم</div>
      <div class="gold-line"></div>
      <div class="table-wrap mt-2"><table>
        <thead><tr><th>القائمة</th><th>نشطة</th><th>موقوفة</th><th>تُستخدم في</th><th>الحالة</th><th>آخر تعديل</th><th></th></tr></thead>
        <tbody>${rows || '<tr><td colspan="7">لا قوائم في هذه المجموعة.</td></tr>'}</tbody>
      </table></div>
    </div>`;
  }

  /* ---------------- العرض ---------------- */
  function render() {
    const lists = definitions();
    if (!lists.length) return '<div class="info-msg">لا قوائم معرَّفة في النظام.</div>';
    if (!selected || !definition(selected)) selected = CATEGORIES[0].keys.find(key => definition(key)) || lists[0].key;
    const edit = canEdit();
    const stats = lists.reduce((out, list) => {
      const live = SystemConfig.lookup(list.key);
      out.active += live.active.length;
      out.retired += live.retired.length;
      return out;
    }, { active: 0, retired: 0 });

    const group = CATEGORIES.find(item => item.id === _group) || CATEGORIES[0];
    const inUse = (typeof retiredStillReferenced === 'function' ? retiredStillReferenced() : []) || [];
    return `<div id="settingsListsUnit">
      <div class="card mb-2">
        <div class="card-title">🧾 القوائم والبيانات المرجعية <span class="badge badge-gold">الوحدة ٤</span> <span class="badge badge-info">${ArCount.label(lists.length, 'list')}</span></div>
        <div class="gold-line"></div>
        <div class="settings-stats mt-2">
          <div class="settings-stat">${ArCount.stat(stats.active, 'option', 'active')}</div>
          <div class="settings-stat">${ArCount.stat(stats.retired, 'option', 'retired')}</div>
          <div class="settings-stat">${ArCount.stat(CATEGORIES.length, 'group')}</div>
        </div>
      </div>

      <div class="tabs nested-tabs mb-2">
        ${CATEGORIES.map(item => `<button type="button" class="${item.id === group.id ? 'active' : ''}" onclick="SettingsLists.selectGroup('${item.id}')">${item.icon || ''} ${esc(item.label)}</button>`).join('')}
      </div>

      ${inUse.length ? `<div class="notice-item notice-warn mb-2">
        <div class="notice-title">${esc(ArCount.count(inUse.length, 'option', 'retired'))} موقوفة ولا تزال مستخدمة</div>
        <div class="notice-text">الإيقاف لا يحذف القيمة من سجلات قديمة. راجع القائمة المعلَّمة قبل أي حذف نهائي.</div>
      </div>` : ''}

      ${renderGroupSummary(group)}

      ${renderCategory(group)}

      ${renderListPanel(selected, edit)}
    </div>`;
  }

  function renderCategory(category) {
    const keys = category.keys.filter(key => definition(key));
    const rows = keys.map(key => {
      const live = SystemConfig.lookup(key);
      const totalRefs = live.active.reduce((sum, value) => sum + references(key, value), 0);
      return `<button type="button" class="lookup-row-btn ${key === selected ? 'active' : ''}" onclick="SettingsLists.select('${key}')">
        <span class="lookup-row-name">${esc(live.label)}</span>
        <span class="lookup-row-count">${ArCount.count(live.active.length, 'option', 'active')}${live.retired.length ? ` • ${ArCount.count(live.retired.length, 'option', 'retired')}` : ''}</span>
        <span class="lookup-row-refs">${ArCount.label(totalRefs, 'record')}</span>
      </button>`;
    }).join('');
    return `<div class="card mb-2">
      <div class="card-title">${category.icon} ${esc(category.label)} <small style="font-weight:400;color:#667">(${ArCount.count(keys.length, 'list')})</small></div>
      <div class="gold-line"></div>
      <div class="lookup-rows">${rows}</div>
    </div>`;
  }

  function renderListPanel(key, edit) {
    const live = SystemConfig.lookup(key);
    const draft = draftFor(key);
    const list = definition(key) || {};
    const activeRows = draft.active.map((value, index) => renderItemRow(key, value, index, 'active', edit)).join('');
    const retiredRows = draft.retired.map((value, index) => renderItemRow(key, value, index, 'retired', edit)).join('');

    return `<div class="card mt-2">
      <div class="card-title">${esc(list.label || key)} <span class="badge ${isDirty(key) ? 'badge-warning' : 'badge-info'}">${isDirty(key) ? 'تعديل غير محفوظ' : 'مطابق للمحفوظ'}</span></div>
      <div class="gold-line"></div>
      <div class="info-msg">${esc(list.where || '')}</div>

      <div class="table-wrap"><table>
        <thead><tr><th>العنصر</th><th>الاستخدام</th><th>الحالة</th><th>الإجراءات</th></tr></thead>
        <tbody>${activeRows || '<tr><td colspan="4">لا خيارات نشطة</td></tr>'}</tbody>
      </table></div>

      ${draft.retired.length ? `<div class="section-header mt-2">الموقوفة — لا تظهر في الإدخال الجديد وتبقى على السجلات القديمة</div>
        <div class="table-wrap"><table>
          <thead><tr><th>العنصر</th><th>الاستخدام</th><th>الحالة</th><th>الإجراءات</th></tr></thead>
          <tbody>${retiredRows}</tbody>
        </table></div>` : ''}

      ${edit ? `<div class="flex gap-1 mt-2" style="flex-wrap:wrap;align-items:center">
        <input type="text" id="lookupAdd_${key}" placeholder="اسم الخيار الجديد" style="max-width:260px">
        <button class="btn btn-outline btn-sm" onclick="SettingsLists.addItem('${key}')">＋ إضافة عنصر</button>
        <button class="btn btn-primary btn-sm" onclick="SettingsLists.save('${key}')">💾 حفظ القائمة</button>
        ${isDirty(key) ? `<button class="btn btn-outline btn-sm" onclick="SettingsLists.reset('${key}')">↺ تجاهل التعديل</button>` : ''}
      </div>` : '<div class="info-msg">عرض فقط — لا تملك صلاحية تعديل الإعدادات.</div>'}

      <div class="notice-item notice-muted mt-2">
        <div class="notice-title">الإيقاف بدل الحذف</div>
        <div class="notice-text">«موقوف» تخرج من استمارات التسجيل الجديدة، وتبقى ظاهرة في سجل من استخدمها. لا حذف لأي عنصر استُخدم مرة واحدة. الحذف النهائي متاح لعنصر موقوف لا يستخدمه سجل واحد فقط.</div>
      </div>
    </div>`;
  }

  function renderItemRow(key, value, index, state, edit) {
    const refs = references(key, value);
    const badge = state === 'active'
      ? '<span class="badge badge-success">نشط</span>'
      : '<span class="badge badge-warning">موقوف</span>';
    const actions = !edit ? '<span class="text-muted">—</span>' : (state === 'active'
      ? `${UI.iconAction({ name: 'edit', label: 'إعادة تسمية', onClick: `SettingsLists.rename('${key}',${index})` })}
         ${UI.iconAction({ name: 'up', label: 'أعلى', onClick: `SettingsLists.move('${key}',${index},-1)` })}
         ${UI.iconAction({ name: 'down', label: 'أسفل', onClick: `SettingsLists.move('${key}',${index},1)` })}
         ${UI.iconAction({ name: 'archive', label: 'إيقاف', tone: 'danger', onClick: `SettingsLists.retire('${key}',${index})` })}`
      : `${UI.iconAction({ name: 'restore', label: 'إرجاع', tone: 'ok', onClick: `SettingsLists.restore('${key}',${index})` })}
         ${UI.iconAction({ name: 'reject', label: 'حذف نهائي', tone: 'danger', onClick: `SettingsLists.destroy('${key}',${index})` })}`);
    return `<tr class="lookup-item ${state === 'retired' ? 'retired' : ''}">
      <td style="font-weight:600">${esc(value)}</td>
      <td>${ArCount.label(refs, 'record')}</td>
      <td>${badge}</td>
      <td style="white-space:nowrap;width:1%">${actions}</td>
    </tr>`;
  }

  /* ---------------- التعديل ---------------- */
  function addItem(key) {
    if (!canEdit()) return toast('لا تملك صلاحية تعديل الإعدادات', 'error');
    const input = document.getElementById(`lookupAdd_${key}`);
    const text = String(input?.value || '').trim();
    if (!text) return toast('اكتب اسمًا للخيار', 'error');
    const draft = draftFor(key);
    if (draft.active.includes(text)) return toast('هذا الخيار موجود بالفعل', 'error');
    if (draft.retired.includes(text)) return toast('هذا الخيار موقوف — أرجعه بدل إضافته', 'error');
    draft.active.push(text);
    refresh();
  }

  function rename(key, index) {
    if (!canEdit()) return;
    const draft = draftFor(key);
    const current = draft.active[index];
    if (current === undefined) return;
    const next = typeof prompt === 'function' ? prompt('الاسم الجديد للخيار', current) : null;
    if (next === null || next === undefined) return;
    const value = String(next).trim();
    if (!value) return toast('اكتب اسمًا للخيار', 'error');
    if (draft.active.some((item, position) => position !== index && item === value)) return toast('هذا الخيار موجود بالفعل', 'error');
    const refs = references(key, current);
    draft.active[index] = value;
    if (refs > 0) toast(`⚠️ ${refs} سجل يستخدم «${current}»؛ إعادة التسمية لا تغيّر السجل القديم`, 'warning');
    refresh();
  }

  function move(key, index, delta) {
    if (!canEdit()) return;
    const draft = draftFor(key);
    const target = index + delta;
    if (target < 0 || target >= draft.active.length) return;
    const [item] = draft.active.splice(index, 1);
    draft.active.splice(target, 0, item);
    refresh();
  }

  function retire(key, index) {
    if (!canEdit()) return;
    const draft = draftFor(key);
    const [item] = draft.active.splice(index, 1);
    if (item && String(item).trim()) draft.retired.push(String(item).trim());
    refresh();
  }

  function restore(key, index) {
    if (!canEdit()) return;
    const draft = draftFor(key);
    const [item] = draft.retired.splice(index, 1);
    if (item && !draft.active.includes(item)) draft.active.push(item);
    refresh();
  }

  /* الحذف النهائي: استثناء محكوم — موقوف، بلا سجل واحد، بتأكيد صريح، ويُسجَّل */
  function destroy(key, index) {
    if (!canEdit()) return toast('لا تملك صلاحية تعديل الإعدادات', 'error');
    const draft = draftFor(key);
    const value = draft.retired[index];
    if (value === undefined) return;
    const refs = references(key, value);
    if (refs > 0) return toast(`لا يمكن الحذف: ${refs} سجل يستخدم «${value}»`, 'error');
    if (typeof confirm !== 'function') return;
    const first = confirm(`حذف «${value}» نهائيًا من ${definition(key)?.label || key}؟\n\nالحذف لا يمكن التراجع عنه. استخدم «إرجاع» بدلًا منه إن كان الخيار سيُستخدم مرة أخرى.`);
    if (!first) return;
    const second = confirm(`تأكيد أخير: حذف «${value}» نهائيًا؟`);
    if (!second) return;
    draft.retired.splice(index, 1);
    persist(key, { deletedValue: value });
  }

  function reset(key) {
    delete drafts[key];
    refresh();
  }

  async function save(key) {
    if (!canEdit()) return toast('لا تملك صلاحية تعديل الإعدادات', 'error');
    return persist(key, {});
  }

  async function persist(key, options) {
    const draft = draftFor(key);
    const active = draft.active.map(value => String(value || '').trim()).filter(Boolean);
    const retired = draft.retired.map(value => String(value || '').trim()).filter(Boolean);
    if (!active.length) return toast('أضف خيارًا واحدًا على الأقل', 'error');
    if (new Set(active).size !== active.length) return toast('يوجد خيار مكرر في القائمة', 'error');
    const before = settings();
    const nextLookups = { ...(before.lookups || {}), [key]: { active, retired } };
    try {
      if (typeof showLoading === 'function') showLoading('جارٍ حفظ القائمة...');
      /* القوائم تمر باعتماد الأب الكاهن كسائر الإعدادات: أمين الخدمة يرسل مسودةً،
         والأب الكاهن يكتب ويعتمد مباشرة. القيمة لا تُطبَّق قبل الاعتماد. */
      let mode = 'direct';
      if (typeof SettingsDraft !== 'undefined' && typeof SettingsDraft.submit === 'function') {
        const result = await SettingsDraft.submit({ key: 'lookups', value: nextLookups, reason: `تعديل قائمة ${definition(key)?.label || key}` });
        mode = result.mode;
      } else {
        await SettingsStore.set('lookups', nextLookups, { expectedVersion: SettingsStore.currentVersion(before) });
      }
      delete drafts[key];
      if (typeof DB !== 'undefined' && typeof DB.addLog === 'function') {
        const label = definition(key)?.label || key;
        const action = options.deletedValue ? `حذف نهائي لعنصر قائمة ${label}` : `تعديل قائمة ${label}`;
        const details = options.deletedValue
          ? `العنصر «${options.deletedValue}» حُذف نهائيًا بعد التأكد من عدم استخدامه`
          : `${active.length} خيارًا — ${retired.length} موقوف`;
        Promise.resolve(DB.addLog({ action, details })).catch(() => {});
      }
      toast(mode === 'draft' ? '✅ أُرسل تعديل القائمة إلى الأب الكاهن للاعتماد' : '✅ حُفظت القائمة');
      refresh();
      return true;
    } catch (error) {
      toast(error?.message || '❌ فشل حفظ القائمة', 'error');
      return false;
    } finally {
      if (typeof hideLoading === 'function') hideLoading();
    }
  }

  const toast = (message, type) => { if (typeof showToast === 'function') showToast(message, type || 'info'); };

  return {
    render, select, selectGroup, addItem, rename, move, retire, restore, destroy, save, reset,
    categories: () => CATEGORIES.slice(), references, retiredStillReferenced,
    FIELD_MAP
  };
})();
