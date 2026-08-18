/* 甲醫聯 — 足部狀況自我檢視 */
(function () {
  'use strict';

  var form = document.getElementById('checkForm');
  var result = document.getElementById('result');
  var hint = document.getElementById('countHint');
  if (!form || !result) return;

  var token = (document.querySelector('meta[name="csrf-token"]') || {}).content || '';

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function selected() {
    return Array.prototype.slice
      .call(form.querySelectorAll('input[name="selected"]:checked'))
      .map(function (el) { return el.value; });
  }

  function updateCount() {
    if (hint) hint.textContent = '已勾選 ' + selected().length + ' 項';
  }

  form.addEventListener('change', updateCount);
  var resetBtn = document.getElementById('resetBtn');
  if (resetBtn) {
    resetBtn.addEventListener('click', function () {
      setTimeout(function () { updateCount(); result.innerHTML = ''; }, 0);
    });
  }

  function render(data) {
    var actions = (data.actions || []).map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('');
    var matched = (data.matched || []).map(function (m) {
      return '<li><strong>' + esc(m.label) + '</strong><br><span style="color:var(--text-faint)">' + esc(m.why) + '</span></li>';
    }).join('');
    var specs = (data.specialties || []).map(function (s) {
      return '<li><strong>' + esc(s.name) + '</strong>　' + esc(s.scope) + '</li>';
    }).join('');

    result.innerHTML =
      '<div class="result result--' + esc(data.level) + '">' +
        '<div class="result__head"><h3>' + esc(data.headline) + '</h3><p>' + esc(data.lead) + '</p></div>' +
        '<div class="result__body">' +
          (matched ? '<h4>你勾選的項目中，最需要留意的是</h4><ul>' + matched + '</ul>' : '') +
          (actions ? '<h4>建議的下一步</h4><ul>' + actions + '</ul>' : '') +
          (specs ? '<h4>可能相關的醫療專業類別</h4><ul>' + specs + '</ul>' +
            '<p class="muted" style="margin:0">實際應該就診的科別，仍需由醫療專業依個別狀況判斷。若不確定，家庭醫學科是合理的起點。</p>' : '') +
        '</div>' +
        (data.disclaimer ? '<div class="result__disclaimer">' + esc(data.disclaimer) + '</div>' : '') +
      '</div>';
    result.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var picks = selected();
    var btn = form.querySelector('button[type="submit"]');
    if (btn) { btn.disabled = true; btn.textContent = '評估中…'; }

    fetch('/api/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
      body: JSON.stringify({ selected: picks }),
      credentials: 'same-origin',
    })
      .then(function (r) { return r.json(); })
      .then(render)
      .catch(function () {
        result.innerHTML = '<div class="notice notice--red">目前無法取得結果，請稍後再試一次。</div>';
      })
      .finally(function () {
        if (btn) { btn.disabled = false; btn.textContent = '看看我的下一步'; }
      });
  });

  updateCount();
})();
