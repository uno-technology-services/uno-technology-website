/* pos2-settings.js — the backup screen: what the newest copy is, whether it is stale, whether the second copy
   actually landed, taking one now, and checking a copy before anyone relies on it. Data comes from the server
   (erp_backup_status / erp_backup / erp_backup_verify); nothing here decides on its own that a backup is fine. */
(function () {
  'use strict';
  var P = window.Pos2;
  var $ = function (id) { return document.getElementById(id); };
  var LANG = (document.documentElement.getAttribute('lang') || 'ar') === 'en' ? 'en' : 'ar';
  var T = function (ar, en) { return LANG === 'ar' ? ar : en; };
  var last = null;

  function setText(id, v) { var e = $(id); if (e) e.textContent = v; }
  /* a path or a machine timestamp inside an Arabic sentence gets reordered by the bidi algorithm ("/tmp/x"
     turns into "tmp/x/"), so those values are wrapped in their own LTR island */
  function ltr(v) { return '<bdi dir="ltr" style="unicode-bidi:isolate;word-break:break-all">' + String(v == null ? '' : v) + '</bdi>'; }
  function setLtr(id, v) { var e = $(id); if (e) e.innerHTML = ltr(v); }
  function chip(id, cls, text) { var e = $(id); if (!e) return; e.className = 'sh-chip' + (cls ? ' ' + cls : ''); e.textContent = text; }

  function age(ms) {
    if (ms == null) return T('مفيش نسخة', 'no backup');
    var m = Math.round(ms / 60000);
    if (m < 1) return T('دلوقتي', 'just now');
    if (m < 60) return T('من ' + m + ' دقيقة', m + ' min ago');
    var h = Math.round(m / 60);
    if (h < 24) return T('من ' + h + ' ساعة', h + ' h ago');
    var d = Math.round(h / 24);
    return T('من ' + d + ' يوم', d + ' d ago');
  }
  function when(iso) {
    if (!iso) return '—';
    /* Latin numerals, like every other number in the app: Arabic-Indic digits on a timestamp read as a different
       clock from the invoices beside it */
    try { return new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }); } catch (e) { return iso; }
  }
  function size(b) {
    if (!b) return '';
    return b >= 1073741824 ? (b / 1073741824).toFixed(b >= 1.07e11 ? 0 : 1) + ' GB' : b >= 1048576 ? Math.round(b / 1048576).toLocaleString('en') + ' MB' : Math.round(b / 1024) + ' KB';
  }
  function hours(ms) { return Math.round((ms / 3600000) * 10) / 10; }

  function render(s) {
    last = s;
    var newest = s.newest;
    if (s.stale) chip('stateChip', 'sh-chip-bad', T('محتاج نسخة', 'stale'));
    else chip('stateChip', 'sh-chip-ok', T('متظبطة', 'healthy'));

    setText('bkAge', age(newest ? newest.age_ms : null));
    if (newest) setLtr('bkAt', when(newest.at)); else setText('bkAt', T('لسه مفيش ولا نسخة', 'no backup yet'));
    /* three facts, three answers: is it recent, has it been opened and checked, did the second copy take it */
    var v = s.verified;
    if (!newest) { setText('bkChecked', T('مفيش نسخة تتحقق', 'no copy to check')); chip('checkChip', '', T('—', '—')); }
    else if (!v) { setText('bkChecked', T('لسه مااتحقتش', 'not checked yet')); chip('checkChip', '', T('مش متحققة', 'unverified')); }
    else if (v.ok) { setLtr('bkChecked', when(v.at)); chip('checkChip', 'sh-chip-ok', T('متحققة', 'verified')); }
    else { setLtr('bkChecked', when(v.at)); chip('checkChip', 'sh-chip-bad', T('التحقق فشل', 'check failed')); }

    setText('bkCount', String(s.count));
    var everyTxt = s.every_ms < 3600000
      ? T('كل ' + Math.max(1, Math.round(s.every_ms / 60000)) + ' دقيقة', 'every ' + Math.max(1, Math.round(s.every_ms / 60000)) + ' min')
      : T('كل ' + hours(s.every_ms) + ' ساعة', 'every ' + hours(s.every_ms) + ' h');
    setText('bkEvery', s.auto ? everyTxt : T('متوقف', 'off'));
    setText('bkKeep', String(s.keep));
    setText('bkMax', s.max == null ? '—' : String(s.max));
    /* the disk number is what turns "backups keep failing" into "the disk is nearly full", so it is on screen
       next to the count rather than buried in a message */
    if (s.free_bytes == null) setText('bkFree', T('مش معروف', 'unknown'));
    else setText('bkFree', size(s.free_bytes) + (s.min_free_bytes ? ' / ' + size(s.min_free_bytes) : ''));

    if (!s.mirror) {
      setText('bkMirror', T('لأ — النسخ على نفس فولدر البرنامج', 'none — copies sit in the app folder'));
    } else if (s.mirror.in_sync) {
      $('bkMirror').innerHTML = T('أيوه — ', 'yes — ') + ltr(s.mirror.dir);
    } else {
      $('bkMirror').innerHTML = T('لأ — آخر نسخة مالحقتش توصل ', 'no — the newest copy did not reach ') + ltr(s.mirror.dir);
    }

    var hint = $('bkHint');
    if (hint) {
      var msg = '';
      var codes = (s.warn || []).map(function (w) { return w.code; });
      var wmsg = function (code) { var w = (s.warn || []).filter(function (x) { return x.code === code; })[0]; return w ? (LANG === 'ar' ? w.message : w.message_en) : ''; };
      if (s.stale && !newest) msg = T('مفيش ولا نسخة محفوظة. خد نسخة دلوقتي.', 'No backup exists yet. Take one now.');
      else if (s.stale) msg = T('آخر نسخة قديمة أكتر من ضعف المدة. خد نسخة دلوقتي.', 'The newest copy is older than twice the cadence. Take one now.');
      else if (newest && !s.verified) msg = T('النسخة الأخيرة حديثة، بس لسه مااتحقتش: اضغط «تحقق» عشان تتأكد إنها تنفع للاسترجاع.', 'The newest copy is recent but has not been checked: press Verify to know it can be restored.');
      else if (s.mirror && !s.mirror.in_sync) msg = T('النسخة المحلية اتاخدت، بس النسخة التانية مالحقتش' + (s.mirror.last_error ? ' (' + s.mirror.last_error + ')' : '') + '.', 'The local copy was written, but the second copy did not land' + (s.mirror.last_error ? ' (' + s.mirror.last_error + ')' : '') + '.');
      /* the growth warnings sit after the three facts: they are about the machine running out of room, not
         about whether the newest copy is usable */
      var extra = [];
      if (codes.indexOf('disk-low') >= 0) extra.push(T('المساحة الحرة على قرص النسخ قليلة', 'Free space on the backup disk is low') + (s.free_bytes != null ? ' (' + size(s.free_bytes) + ')' : '') + T('. خد نسخة، ونضّف نسخ قديمة قبل ما القرص يتملى.', '. Take a copy, and clear old ones before the disk fills.'));
      if (codes.indexOf('ceiling') >= 0) extra.push(wmsg('ceiling') + T('. النسخ الأقدم بتتمسح لوحدها، بس راجع المساحة.', '. The oldest copies are removed automatically, but check the space.'));
      if (extra.length) msg = (msg ? msg + ' ' : '') + extra.join(' ');
      hint.textContent = msg;
      hint.className = 'p2-note' + (msg ? ((s.mirror && !s.mirror.in_sync && !s.stale) || (extra.length) ? ' is-bad' : '') : '');
    }

    var list = $('bkList');
    if (list) {
      list.innerHTML = '';
      var checks = {};
      (s.checks || []).forEach(function (c) { checks[c.name] = c; });
      (s.files || []).forEach(function (f) {
        var li = document.createElement('li');
        var chk = checks[f.name];
        li.className = 'bk-row' + (chk ? (chk.ok ? ' is-ok' : ' is-bad') : '');
        li.setAttribute('data-name', f.name);
        li.innerHTML = '<span class="bk-row-n">' + ltr(f.name) + '</span>'
          + '<span class="bk-row-m">' + ltr(when(f.at) + ' · ' + size(f.size)) + '</span>'
          + '<button type="button" class="bk-row-b" data-act="verify">' + T('تحقق', 'Verify') + '</button>'
          + (chk ? '<span class="bk-row-s">' + (chk.ok
            ? T('سليمة · ' + chk.invoices + ' فاتورة · ' + chk.entries + ' قيد · اتحققت ', 'whole · ' + chk.invoices + ' invoices · ' + chk.entries + ' entries · checked ') + ltr(when(chk.at))
            : T('التحقق فشل · ', 'check failed · ') + ltr(when(chk.at))) + '</span>' : '');
        li.querySelector('[data-act=verify]').addEventListener('click', function () { verify(f.name, li); });
        list.appendChild(li);
      });
      chip('listChip', '', String((s.files || []).length));
    }
  }

  function fail(e) {
    var msg = String(e && e.message || e || '');
    var hint = $('bkHint');
    if (hint) {
      hint.textContent = /401|403|PERM|صلاحي/.test(msg)
        ? T('الشاشة دي للمالك أو المدير. سجّل دخول بحساب مالوش صلاحية النسخ.', 'This screen is for the owner or an admin.')
        : T('مش قادر أقرأ حالة النسخ: ', 'Could not read the backup state: ') + msg.slice(0, 120);
      hint.className = 'p2-note is-bad';
    }
    chip('stateChip', 'sh-chip-bad', T('مش معروف', 'unknown'));
  }

  function load() { return P.rpc('erp_backup_status').then(render).catch(fail); }

  function veil(on, title, sub) {
    var v = $('bkVeil');
    if (!v) return;
    v.hidden = !on;
    if (title) setText('bkVeilT', title);
    if (sub) setText('bkVeilS', sub);
  }

  function take() {
    var b = $('takeCta');
    if (b) b.disabled = true;
    veil(true, T('باخد نسخة…', 'Taking a backup…'), T('البيع بيكمل عادي.', 'The till keeps selling.'));
    P.rpc('erp_backup').then(function (r) {
      veil(false);
      if (b) b.disabled = false;
      if (r && r.ok) {
        setText('bkBotTip', T('اتاخدت نسخة سليمة فيها ' + (r.counts && r.counts.invoices || 0) + ' فاتورة.', 'A whole copy was written with ' + (r.counts && r.counts.invoices || 0) + ' invoices.'));
        if (r.mirror && r.mirror.dir && !r.mirror.ok) setText('bkBotTip', T('النسخة المحلية اتاخدت، بس التانية مالحقتش: ' + (r.mirror.error || ''), 'The local copy was written; the second copy failed: ' + (r.mirror.error || '')));
      } else if (r && r.refused) {
        /* the server refused before writing: say its reason, not a generic failure */
        setText('bkBotTip', LANG === 'ar' ? (r.message || '') : (r.message_en || r.message || ''));
      } else {
        setText('bkBotTip', T('النسخة مطلعتش سليمة. راجع المساحة على الجهاز.', 'The copy did not come out whole. Check the disk space.'));
      }
      return load();
    }).catch(function (e) {
      veil(false);
      if (b) b.disabled = false;
      setText('bkBotTip', T('النسخة مطلعتش: ', 'The backup failed: ') + String(e && e.message || e).slice(0, 100));
    });
  }

  function verify(name, row) {
    var btn = row && row.querySelector('[data-act=verify]');
    if (btn) { btn.disabled = true; btn.textContent = T('بيفحص…', 'Checking…'); }
    P.rpc('erp_backup_verify', { name: name }).then(function (r) {
      if (btn) { btn.disabled = false; btn.textContent = T('تحقق', 'Verify'); }
      if (row && r && !r.ok) {
        row.classList.remove('is-ok'); row.classList.add('is-bad');
        var bad = row.querySelector('.bk-row-s');
        if (bad) bad.textContent = T('مش سليمة: ' + (r.error || r.integrity || ''), 'not usable: ' + (r.error || r.integrity || ''));
      }
      /* the row is drawn from what the server recorded, so a refresh cannot show a state the database does not know */
      load();
    }).catch(function (e) {
      if (btn) { btn.disabled = false; btn.textContent = T('تحقق', 'Verify'); }
      if (row) { row.classList.remove('is-ok'); row.classList.add('is-bad'); }
      var s = row && row.querySelector('.bk-row-s');
      if (s) s.textContent = String(e && e.message || e).slice(0, 120);
    });
  }

  document.addEventListener('click', function (ev) {
    var el = ev.target.closest ? ev.target.closest('[data-act]') : null;
    if (!el) return;
    var act = el.getAttribute('data-act');
    if (act === 'take') { ev.preventDefault(); take(); }
    if (act === 'refresh') { ev.preventDefault(); load(); }
    if (act === 'back') { location.href = 'pos.html'; }
    if (act === 'theme') {
      var cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', cur);
      try { localStorage.setItem('uno.theme', cur); } catch (e) {}
    }
  });

  try { var th = localStorage.getItem('uno.theme'); if (th) document.documentElement.setAttribute('data-theme', th); } catch (e) {}
  if (P && P.rpc) load(); else fail('no api');
})();
