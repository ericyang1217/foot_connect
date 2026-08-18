/* 甲醫聯 — 後台共用行為 */
(function () {
  'use strict';

  // 危險操作的二次確認（以 data-confirm 宣告，不使用 inline handler，符合 CSP）
  document.addEventListener('submit', function (e) {
    var msg = e.target.getAttribute && e.target.getAttribute('data-confirm');
    if (msg && !window.confirm(msg)) e.preventDefault();
  });

  // 下拉選單即時送出
  document.querySelectorAll('select[data-autosubmit]').forEach(function (sel) {
    sel.addEventListener('change', function () { sel.form.submit(); });
  });

  // 圖片上傳
  var btn = document.getElementById('imgUpload');
  if (btn) {
    var input = document.getElementById('imgFile');
    var status = document.getElementById('imgStatus');
    var result = document.getElementById('imgResult');
    var token = (document.querySelector('meta[name="csrf-token"]') || {}).content || '';
    var adminPath = window.location.pathname.split('/r/')[0];

    btn.addEventListener('click', function () {
      if (!input.files || !input.files[0]) { status.textContent = '請先選擇檔案。'; return; }
      var fd = new FormData();
      fd.append('image', input.files[0]);
      btn.disabled = true;
      status.textContent = '上傳中…';

      fetch(adminPath + '/upload', {
        method: 'POST',
        headers: { 'X-CSRF-Token': token },
        body: fd,
        credentials: 'same-origin',
      })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (res) {
          if (!res.ok) throw new Error(res.j.error || '上傳失敗');
          status.textContent = '上傳成功。';
          result.innerHTML =
            '<p class="hint" style="margin:0 0 6px">圖片網址（可貼進封面欄位或內容的 img 標籤）：</p>' +
            '<p class="secret" style="margin:0">' + res.j.url + '</p>' +
            '<img src="' + res.j.url + '" alt="" style="max-width:260px;margin-top:12px;border-radius:6px">';
        })
        .catch(function (err) { status.textContent = err.message; })
        .finally(function () { btn.disabled = false; });
    });
  }
})();
