'use strict';
/**
 * 足部狀況自我檢視項目。
 * level: red = 建議儘速由醫療專業評估；amber = 建議安排醫療評估、非醫療照護不應繼續處理；green = 可先日常照護並觀察
 * 本檢視僅為衛教資訊與就醫指引，不進行診斷，也不能取代醫療專業判斷。
 */
const checkitems = [
  { slug: 'wound-nonhealing', order: 1, group: '傷口與感染', label: '足部有傷口超過兩週沒有癒合，或反而變大', level: 'red',
    why: '不癒合的傷口可能牽涉循環、感染或其他潛在狀況，需要醫療專業評估。' },
  { slug: 'infection-signs', order: 2, group: '傷口與感染', label: '出現紅、腫、熱、痛，或有分泌物、化膿', level: 'red',
    why: '這是典型的發炎或感染警訊，非醫療場所不應繼續處理。' },
  { slug: 'fever-with-foot', order: 3, group: '傷口與感染', label: '足部不適同時合併發燒或畏寒', level: 'red',
    why: '全身性症狀合併局部發炎，需要儘速由醫療專業評估。' },
  { slug: 'diabetes-any', order: 4, group: '高風險族群', label: '本身有糖尿病，且足部出現任何異常（含小傷口、水泡、繭下變色）', level: 'red',
    why: '糖尿病患者因神經與血管變化，足部傷口與感染風險較高，小問題也應提早評估。' },
  { slug: 'numbness', order: 5, group: '高風險族群', label: '腳有麻木、刺痛，或感覺變得遲鈍', level: 'red',
    why: '感覺變化會讓人失去對傷害的警覺，需要醫療專業評估原因。' },
  { slug: 'circulation', order: 6, group: '高風險族群', label: '腳趾發黑、發紫、冰冷，或走路時小腿疼痛需要停下來休息', level: 'red',
    why: '可能與周邊循環有關，屬於需要儘速評估的狀況。' },
  { slug: 'nail-dark-streak', order: 7, group: '指甲變化', label: '指甲出現新的黑色或褐色縱向條紋，或條紋變寬、延伸到甲溝周圍皮膚', level: 'red',
    why: '新生的色素性變化需要由醫療專業判斷性質，不應以照護方式處理或觀望。' },
  { slug: 'nail-color', order: 8, group: '指甲變化', label: '指甲變黃、變白、變綠或變黑（非外傷造成）', level: 'amber',
    why: '指甲變色原因很多，是否為黴菌感染需要檢驗才能確認，不能只靠外觀判斷。' },
  { slug: 'nail-thick', order: 9, group: '指甲變化', label: '指甲明顯變厚、變脆、易碎或與甲床分離', level: 'amber',
    why: '厚甲可能來自感染、外傷或其他狀況，處理前應先釐清原因。' },
  { slug: 'ingrown-recurrent', order: 10, group: '指甲變化', label: '嵌甲（凍甲）反覆發作，修了又長回來', level: 'amber',
    why: '反覆發作通常代表結構性問題，需要醫療專業評估處置方式。' },
  { slug: 'paronychia', order: 11, group: '指甲變化', label: '甲溝周圍反覆紅腫或疼痛', level: 'amber',
    why: '反覆的甲溝發炎需要醫療評估，非醫療照護持續處理可能延誤。' },
  { slug: 'skin-peeling', order: 12, group: '皮膚狀況', label: '足部反覆脫皮、搔癢、起小水泡，或指縫潮濕破皮', level: 'amber',
    why: '外觀相似的皮膚狀況成因不同，建議由醫療專業評估後再決定照護方式。' },
  { slug: 'skin-crack', order: 13, group: '皮膚狀況', label: '腳跟龜裂到出血或疼痛', level: 'amber',
    why: '已破皮代表屏障受損，有感染風險，應先評估再照護。' },
  { slug: 'callus-painful', order: 14, group: '皮膚狀況', label: '厚繭或雞眼壓下去會痛、周圍變色', level: 'amber',
    why: '疼痛與變色可能代表下方有其他狀況，不建議自行削除。' },
  { slug: 'callus-plain', order: 15, group: '一般照護', label: '足部有厚繭但不痛、沒有變色', level: 'green',
    why: '通常屬於日常照護範圍，維持保濕與適當鞋襪即可，並持續觀察。' },
  { slug: 'dry-skin', order: 16, group: '一般照護', label: '皮膚乾燥、輕微脫屑，沒有搔癢或破皮', level: 'green',
    why: '多屬保濕與生活習慣可改善的範圍。' },
  { slug: 'nail-length', order: 17, group: '一般照護', label: '只是指甲太長需要修剪，外觀顏色與厚度正常', level: 'green',
    why: '屬於一般照護範圍，注意修剪方式即可。' },
];

const settings = [
  { key: 'site.notice', value: '本站內容為足部健康教育與就醫指引資訊，不提供診斷、治療或醫療建議。' },
  { key: 'site.contactEmail', value: 'contact@nailmedlink.tw' },
  { key: 'site.contactPhone', value: '' },
];

module.exports = { checkitems, settings };
