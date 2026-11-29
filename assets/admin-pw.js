/* admin-pw v1: set/reset password for a staff login from the employee dialog.
   FLAG OFF by default: nothing is added unless window.UNO_FLAGS.pwReset === true (set it in config only after sign-off).
   Calls only rpc/emp_find_login (existing) and rpc/admin_set_password (0193). The password is never stored, logged or put in a URL. */
(function () {
  var F = function () { return !!(window.UNO_FLAGS && window.UNO_FLAGS.pwReset === true); };
  var ar = function () { return window.UNO_LANG !== "en"; };
  var T = function (a, e) { return ar() ? a : e; };
  function api(path, body) {
    var C = window.UNO_CFG || {};
    return window.CLOUD.token().then(function (t) {
      return fetch(C.url + "/rest/v1/" + path, { method: "POST", headers: { apikey: C.key, Authorization: "Bearer " + t, "Content-Type": "application/json" }, body: JSON.stringify(body) })
        .then(function (r) { return r.text().then(function (x) { var j = null; try { j = JSON.parse(x); } catch (e) {} if (!r.ok) throw new Error((j && (j.message || j.hint)) || "error " + r.status); return j; }); });
    });
  }
  function el(h) { var d = document.createElement("div"); d.innerHTML = h; return d.firstChild; }
  function inject() {
    if (!F()) return;
    var sv = document.getElementById("ef-sv"); if (!sv || document.getElementById("pw-open")) return;
    var tb = sv.parentNode;
    var b = el('<button class="sec" id="pw-open" type="button" style="min-height:48px">' + T("كلمة المرور", "Password") + "</button>");
    tb.insertBefore(b, sv.nextSibling);
    b.onclick = function () {
      var old = document.getElementById("pw-box"); if (old) { old.remove(); return; }
      var box = el('<div id="pw-box" style="margin-top:14px;padding:14px;border:1px solid var(--ln,#ECE5DE);border-radius:14px">' +
        '<b>' + T("تعيين / إعادة تعيين كلمة المرور", "Set or reset password") + "</b>" +
        '<p class="hint" style="margin:6px 0 10px">' + T("تظهر كلمة المرور المولّدة مرة واحدة فقط. سلّمها باليد أو برابط آمن، ولا ترسلها في محادثة. تنتهي جلسات الموظف الحالية.", "A generated password is shown once. Hand it over in person or by a secure link, never in chat. The employee's current sessions end.") + "</p>" +
        '<div class="tb"><button type="button" id="pw-gen" style="min-height:48px">' + T("توليد كلمة مرور", "Generate password") + "</button></div>" +
        '<label class="f" style="margin-top:10px"><span>' + T("أو اكتب كلمة مرور (10 أحرف على الأقل)", "Or type one (10+ characters)") + '</span><input id="pw-in" type="password" autocomplete="new-password" dir="ltr" style="min-height:44px;font-size:16px;width:100%"></label>' +
        '<div class="tb"><button class="sec" type="button" id="pw-set" style="min-height:48px">' + T("تعيين", "Set") + "</button></div>" +
        '<p id="pw-er" class="dirty"></p><div id="pw-out"></div></div>');
      tb.parentNode.insertBefore(box, tb.nextSibling);
      var er = box.querySelector("#pw-er"), out = box.querySelector("#pw-out");
      function run(mode, pw) {
        er.textContent = ""; out.innerHTML = "";
        var em = (document.getElementById("ef-em") || {}).value || "";
        if (!confirm(T("تأكيد تغيير كلمة مرور ", "Confirm password change for ") + em + " ؟")) return;
        api("rpc/emp_find_login", { p_email: em.trim() }).then(function (u) {
          if (!u || !u.user_id) throw new Error(T("لا يوجد حساب دخول مربوط بهذا الإيميل", "No login exists for this email"));
          return api("rpc/admin_set_password", { p_user: u.user_id, p_mode: mode, p_password: pw || null });
        }).then(function (r) {
          box.querySelector("#pw-in").value = "";
          if (r && r.generated) {
            out.innerHTML = '<div dir="ltr" style="font:600 18px/1.4 ui-monospace,monospace;padding:12px;border-radius:12px;background:#FFF4EC;word-break:break-all" id="pw-val"></div><p class="hint">' + T("لن تظهر مرة أخرى.", "It will not be shown again.") + "</p>";
            out.querySelector("#pw-val").textContent = r.generated;
          } else out.innerHTML = '<p class="hint">' + T("تم التعيين ✓", "Password set ✓") + "</p>";
        }).catch(function (e) { er.textContent = e.message; });
      }
      box.querySelector("#pw-gen").onclick = function () { run("generate"); };
      box.querySelector("#pw-set").onclick = function () { run("set", box.querySelector("#pw-in").value); };
    };
  }
  new MutationObserver(function () { if (F()) inject(); }).observe(document.documentElement, { childList: true, subtree: true });
})();
