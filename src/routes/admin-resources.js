'use strict';
/**
 * 後台通用資源定義：一份 schema 同時驅動清單、表單、驗證與清洗。
 * type: text | textarea | html | number | select | tags | date | bool
 */

const STATUS = [
  { value: 'draft', label: '草稿' },
  { value: 'published', label: '已發布' },
  { value: 'archived', label: '已下架' },
];

const RESOURCES = {
  articles: {
    label: '百科文章',
    single: '文章',
    icon: 'doc',
    sort: { publishedAt: -1 },
    search: ['title', 'summary', 'tags'],
    slugFrom: 'title',
    columns: [
      { f: 'title', label: '標題', primary: true },
      { f: 'category', label: '分類', lookup: 'categories' },
      { f: 'status', label: '狀態', badge: true },
      { f: 'publishedAt', label: '發布日', type: 'date' },
      { f: 'views', label: '瀏覽', type: 'number' },
    ],
    fields: [
      { f: 'title', label: '標題', type: 'text', required: true, max: 120 },
      { f: 'slug', label: '網址代稱', type: 'text', max: 120, hint: '留空會依標題自動產生' },
      { f: 'category', label: '分類', type: 'select', required: true, optionsFrom: { collection: 'categories', value: 'slug', label: 'name' } },
      { f: 'status', label: '狀態', type: 'select', required: true, options: STATUS, default: 'draft' },
      { f: 'summary', label: '摘要', type: 'textarea', required: true, max: 300, hint: '會出現在列表與搜尋結果，也是 SEO 描述' },
      { f: 'tags', label: '標籤', type: 'tags', max: 40, maxItems: 8 },
      { f: 'readMinutes', label: '閱讀分鐘', type: 'number', default: 4, min: 1, max: 60 },
      { f: 'author', label: '作者署名', type: 'text', max: 40, default: '甲醫聯編輯部' },
      { f: 'cover', label: '封面圖網址', type: 'text', max: 300, hint: '可用下方上傳功能取得網址' },
      { f: 'publishedAt', label: '發布時間', type: 'date' },
      { f: 'body', label: '內容', type: 'html', required: true, max: 120000 },
    ],
  },

  categories: {
    label: '百科分類',
    single: '分類',
    icon: 'tag',
    sort: { order: 1 },
    search: ['name'],
    slugFrom: 'name',
    columns: [
      { f: 'order', label: '排序', type: 'number' },
      { f: 'name', label: '名稱', primary: true },
      { f: 'slug', label: '代稱' },
      { f: 'intro', label: '說明' },
    ],
    fields: [
      { f: 'name', label: '名稱', type: 'text', required: true, max: 40 },
      { f: 'slug', label: '代稱', type: 'text', max: 40 },
      { f: 'order', label: '排序', type: 'number', default: 10 },
      { f: 'intro', label: '說明', type: 'textarea', max: 200 },
    ],
  },

  courses: {
    label: '課程',
    single: '課程',
    icon: 'book',
    sort: { level: 1 },
    search: ['title', 'subtitle'],
    slugFrom: 'title',
    columns: [
      { f: 'level', label: 'LEVEL', type: 'number' },
      { f: 'title', label: '課程名稱', primary: true },
      { f: 'subtitle', label: '副標' },
      { f: 'hours', label: '時數', type: 'number' },
    ],
    fields: [
      { f: 'title', label: '課程名稱', type: 'text', required: true, max: 60 },
      { f: 'slug', label: '代稱', type: 'text', max: 40 },
      { f: 'level', label: 'LEVEL', type: 'number', required: true, default: 1, min: 1, max: 9 },
      { f: 'subtitle', label: '副標', type: 'text', max: 120 },
      { f: 'hours', label: '時數', type: 'number', default: 6, min: 1, max: 200 },
      { f: 'audience', label: '對象', type: 'tags', max: 30, maxItems: 8 },
      { f: 'outline', label: '課程大綱', type: 'lines', max: 120, maxItems: 20, hint: '一行一項' },
      { f: 'outcome', label: '學習成果', type: 'textarea', max: 300 },
    ],
  },

  checkitems: {
    label: '自我檢視項目',
    single: '檢視項目',
    icon: 'check',
    sort: { order: 1 },
    search: ['label', 'group'],
    slugFrom: 'label',
    columns: [
      { f: 'order', label: '排序', type: 'number' },
      { f: 'group', label: '分組' },
      { f: 'label', label: '項目敘述', primary: true },
      { f: 'level', label: '層級', badge: true },
    ],
    fields: [
      { f: 'label', label: '項目敘述', type: 'text', required: true, max: 160 },
      { f: 'slug', label: '代稱', type: 'text', max: 60 },
      { f: 'group', label: '分組', type: 'text', required: true, max: 30 },
      {
        f: 'level',
        label: '層級',
        type: 'select',
        required: true,
        options: [
          { value: 'red', label: 'red｜建議儘速醫療評估' },
          { value: 'amber', label: 'amber｜建議安排評估、停止處理' },
          { value: 'green', label: 'green｜日常照護範圍' },
        ],
        default: 'amber',
      },
      { f: 'order', label: '排序', type: 'number', default: 50 },
      { f: 'why', label: '說明', type: 'textarea', required: true, max: 300 },
    ],
  },

  mednetwork: {
    label: '醫療資源網',
    single: '專業類別',
    icon: 'net',
    sort: { order: 1 },
    search: ['name', 'scope'],
    columns: [
      { f: 'order', label: '排序', type: 'number' },
      { f: 'name', label: '專業類別', primary: true },
      { f: 'scope', label: '範圍' },
    ],
    fields: [
      { f: 'name', label: '專業類別', type: 'text', required: true, max: 40 },
      { f: 'order', label: '排序', type: 'number', default: 10 },
      { f: 'scope', label: '範圍說明', type: 'textarea', required: true, max: 300 },
      { f: 'note', label: '適用情境', type: 'textarea', max: 200 },
    ],
  },
};

module.exports = { RESOURCES, STATUS };
