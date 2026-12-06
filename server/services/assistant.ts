import { all, getSetting, today, type DB } from '../db.ts';
import { schoolInfo } from '../routes/public.ts';
import { CLASS_CATALOGUE, SPORTS, whatsappUrl } from '../../shared/school.ts';
import { publicHolidays } from './planner.ts';

/**
 * "Aapa" — the school's helper on the website.
 * Answers common questions from the school's own data in English, Urdu or Roman Urdu.
 * If ANTHROPIC_API_KEY is set, replies come from Claude using the same facts; otherwise the built-in answers are used.
 */
export type Lang = 'en' | 'ur' | 'roman';
export interface AssistantReply { reply: string; lang: Lang; suggestions: string[]; whatsapp: string; source: 'ai' | 'built-in' }
type T = Record<Lang, string>;

const ROMAN_WORDS = /\b(kya|kia|kaise|kese|kaisay|hai|hain|hy|he|ho|kab|kahan|kitni|kitna|kitne|mujhe|mujhy|chahiye|chahye|batao|btao|bataen|bta|ap|aap|apka|apki|ka|ki|ke|ko|se|sy|mein|main|nahi|nhi|haan|han|ji|shukriya|salam|assalam|dakhla|dakhila|fees?|kitab|bacha|bachay|bachon|school\s+ka|timing|chutti|chuttiyan|chhutti|kaun|konsa|konsi|kis)\b/i;

export function detectLang(text: string, hint?: string): Lang {
  if (/[؀-ۿ]/.test(text)) return 'ur';
  if (ROMAN_WORDS.test(text)) return 'roman';
  if (hint === 'ur' || hint === 'roman') return hint;
  return 'en';
}

const norm = (s: string) => s.toLowerCase().replace(/[؟?!.,،]/g, ' ').replace(/\s+/g, ' ').trim();

const INTENTS: { id: string; words: RegExp }[] = [
  { id: 'greet', words: /\b(hi|hello|hey|salam|assalam|aoa|asalam)\b|السلام|سلام|ہیلو/ },
  { id: 'thanks', words: /\b(thanks?|thank you|shukriya|shukria|jazakallah|bye|allah hafiz)\b|شکریہ|اللہ حافظ/ },
  { id: 'admission', words: /\b(admission|admit|enrol|enroll|apply|application|dakhla|dakhila|daakhla|form|seat|seats|documents?|b-?form|track|reference)\b|داخلہ|داخلے|فارم|درخواست/ },
  { id: 'fees', words: /\b(fee|fees|challan|chalan|payment|pay|dues|kitni fee|monthly|scholarship|discount)\b|فیس|چالان|ادائیگی/ },
  { id: 'contact', words: /\b(contact|phone|number|call|whats ?app|email|address|location|where|kahan|kahaan|map|visit|office)\b|رابطہ|فون|نمبر|پتہ|کہاں|واٹس/ },
  { id: 'timing', words: /\b(time|timing|timings|hours|open|close|closing|opening|waqt|kab khulta|chutti ka time|start|starts)\b|وقت|اوقات|ٹائم/ },
  { id: 'sports', words: /\b(sports?|cricket|football|badminton|athletics|race|games?|khel|khelna|table tennis|sports day|playground|ground|pe)\b|کھیل|کرکٹ|فٹبال|اسپورٹس/ },
  { id: 'holidays', words: /\b(holiday|holidays|vacation|vacations|chutti|chuttiyan|chhutti|off day|event|events|function|calendar|upcoming)\b|چھٹی|چھٹیاں|تعطیلات|تقریب/ },
  { id: 'notices', words: /\b(notice|notices|news|announcement|latest|update|khabar)\b|نوٹس|اعلان|خبر/ },
  { id: 'subjects', words: /\b(subjects?|syllabus|curriculum|books?|kitab|kitaben|parhai|parhate|padhai|class \d+|grade \d+|\d+(st|nd|rd|th) class|classes)\b|مضامین|نصاب|کلاس|جماعت/ },
  { id: 'teachers', words: /\b(teachers?|staff|ustad|ustani|faculty|qualified|principal)\b|اساتذہ|استاد|ٹیچر|پرنسپل/ },
  { id: 'facilities', words: /\b(facilit\w*|lab|library|computer|science|classroom|building|campus|transport|van|bus|canteen|ac|fan)\b|لیب|لائبریری|کمپیوٹر|سہولت/ },
  { id: 'portal', words: /\b(login|log in|portal|password|account|username|dashboard|app|online)\b|لاگ ان|پاس ورڈ|پورٹل/ },
  { id: 'results', words: /\b(result|results|report card|marks|exam|exams|test|tests|grade|position)\b|نتیجہ|رزلٹ|امتحان|نمبر/ },
  { id: 'homework', words: /\b(homework|home work|assignment|kaam|diary)\b|ہوم ورک|کام/ },
];

function intentOf(text: string): string | null {
  const t = norm(text);
  let best: string | null = null;
  let score = 0;
  for (const it of INTENTS) {
    const n = (t.match(new RegExp(it.words.source, 'gi')) ?? []).length;
    if (n > score) { score = n; best = it.id; }
  }
  return best;
}

const SUGGEST: Record<Lang, string[]> = {
  en: ['How do I apply for admission?', 'What are the school timings?', 'Which sports do you offer?', 'Upcoming holidays', 'How can I pay the fee?'],
  roman: ['Admission kaise hota hai?', 'School ki timing kya hai?', 'Konsi sports hain?', 'Chuttiyan kab hain?', 'Fee kaise jama karein?'],
  ur: ['داخلہ کیسے ہوتا ہے؟', 'اسکول کے اوقات کیا ہیں؟', 'کون سے کھیل ہوتے ہیں؟', 'چھٹیاں کب ہیں؟', 'فیس کیسے جمع کروائیں؟'],
};

/** Plain facts about the school, used for built-in answers and as context for the AI model. */
export function schoolFacts(db: DB) {
  const info = schoolInfo(db);
  const t = today(db);
  const until = new Date(Date.parse(t) + 120 * 86400000).toISOString().slice(0, 10);
  const events = all<any>(db, `SELECT title, category, start_date, end_date, start_time, location FROM calendar_events
      WHERE audience = 'all' AND class_id IS NULL AND end_date >= ? AND start_date <= ? ORDER BY start_date LIMIT 8`, t, until);
  const notices = all<any>(db, `SELECT title, category, event_date, published_at FROM announcements WHERE is_public = 1 AND published_at <= datetime('now')
      ORDER BY is_pinned DESC, published_at DESC LIMIT 4`);
  const dated = all<any>(db, `SELECT title, event_date start_date, event_date end_date, NULL start_time FROM announcements
      WHERE is_public = 1 AND audience = 'all' AND event_date BETWEEN ? AND ?`, t, until);
  const seen = new Set(events.map((e) => e.title.toLowerCase()));
  for (const d of dated) if (!seen.has(d.title.toLowerCase())) events.push(d);
  for (const h of publicHolidays(t, until)) events.push({ title: `${h.title} (public holiday)`, start_date: h.start, end_date: h.end, start_time: null });
  events.sort((a, b) => a.start_date.localeCompare(b.start_date));
  events.splice(8);
  const classes = all<any>(db, `SELECT c.grade, (SELECT group_concat(s.name, ', ') FROM class_subjects cs JOIN subjects s ON s.id = cs.subject_id WHERE cs.class_id = c.id) subjects
      FROM classes c WHERE c.is_active = 1 ORDER BY c.grade`);
  const demo = getSetting(db, 'demo_mode', false);
  return { info, events, notices, classes, demo, today: t };
}

const fmt = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const pick = (lang: Lang, t: T) => t[lang];
const isReal = (s: string) => !!s && !s.startsWith('[');

function builtIn(db: DB, text: string, lang: Lang): string {
  const f = schoolFacts(db);
  const { info } = f;
  const wa = info.phone;
  const intent = intentOf(text);
  const gradeMatch = norm(text).match(/(?:class|grade|jamat|jamaat|کلاس|جماعت)\s*(\d{1,2})|\b(\d{1,2})\s*(?:st|nd|rd|th)?\s*(?:class|grade)/);
  const grade = gradeMatch ? Number(gradeMatch[1] ?? gradeMatch[2]) : null;

  switch (intent) {
    case 'greet':
      return pick(lang, {
        en: `Assalam-o-Alaikum! I'm Aapa, the helper of ${info.name}. Ask me about admissions, timings, classes, sports, holidays or fees.`,
        roman: `Assalam-o-Alaikum! Main Aapa hoon, ${info.name} ki helper. Admission, timing, classes, sports, chuttiyon ya fees ke baare mein poochiye.`,
        ur: `السلام علیکم! میں آپا ہوں، ${info.name} کی مددگار۔ داخلے، اوقات، کلاسوں، کھیلوں، چھٹیوں یا فیس کے بارے میں پوچھیے۔`,
      });
    case 'thanks':
      return pick(lang, { en: 'You are welcome! Allah Hafiz. If you need anything else, just ask.', roman: 'Koi baat nahi! Allah Hafiz. Kuch aur poochna ho to zaroor poochiye.', ur: 'کوئی بات نہیں! اللہ حافظ۔ کچھ اور پوچھنا ہو تو ضرور پوچھیے۔' });
    case 'admission':
      return pick(lang, {
        en: `Admissions are open for Classes 1 to 10.\n1. Open the Admissions page and fill in the online form (child's details, parent's phone, previous school; you can attach a B-form or last result).\n2. You'll get a reference number — keep it.\n3. Use "Track application" with that number to see the status.\nThe school reviews every application; a seat is confirmed only after the office approves it. For help, call or WhatsApp ${wa}.`,
        roman: `Class 1 se 10 tak admission khule hain.\n1. Website par Admissions page kholein aur online form bharein (bachay ki details, walid ka phone, pichla school; B-form ya pichla result bhi laga sakte hain).\n2. Aap ko ek reference number milega — sambhal kar rakhein.\n3. "Track application" mein woh number daal kar status dekhein.\nSchool har form khud dekhta hai; seat office ki manzoori ke baad hi pakki hoti hai. Madad ke liye ${wa} par call ya WhatsApp karein.`,
        ur: `جماعت 1 سے 10 تک داخلے جاری ہیں۔\n1۔ ویب سائٹ پر Admissions کا صفحہ کھولیں اور آن لائن فارم پُر کریں۔ ب فارم یا پچھلا نتیجہ بھی لگا سکتے ہیں۔\n2۔ آپ کو ایک ریفرنس نمبر ملے گا، اسے سنبھال کر رکھیں۔\n3۔ "Track application" میں یہ نمبر ڈال کر اسٹیٹس دیکھیں۔\nداخلہ دفتر کی منظوری کے بعد ہی پکا ہوتا ہے۔ مدد کے لیے ${wa} پر کال یا واٹس ایپ کریں۔`,
      });
    case 'fees':
      return pick(lang, {
        en: `Fees depend on the class, so please ask the office for the current fee for your child's class: call or WhatsApp ${wa}.\nStudents and parents can download the fee challan any time: log in → Fees → "Download challan" → Download PDF. Pay at the bank shown on the challan before the due date to avoid the late fee.`,
        roman: `Fee class ke hisaab se hoti hai, is liye apne bachay ki class ki fee ke liye office se poochein: ${wa} par call ya WhatsApp karein.\nStudent aur parent kabhi bhi fee challan download kar sakte hain: login → Fees → "Download challan" → Download PDF. Due date se pehle challan par likhe bank mein jama karwayein taake late fee na lage.`,
        ur: `فیس جماعت کے حساب سے ہوتی ہے، اس لیے اپنے بچے کی جماعت کی فیس کے لیے دفتر سے رابطہ کریں: ${wa} پر کال یا واٹس ایپ کریں۔\nطالب علم اور والدین لاگ ان کر کے Fees میں جا کر فیس چالان ڈاؤن لوڈ کر سکتے ہیں۔ لیٹ فیس سے بچنے کے لیے آخری تاریخ سے پہلے بینک میں جمع کروائیں۔`,
      });
    case 'contact': {
      const addr = isReal(info.address) ? info.address : '';
      return pick(lang, {
        en: `Phone / WhatsApp: ${wa}\nEmail: ${info.email}${addr ? `\nAddress: ${addr}` : ''}\nOffice hours: ${info.hours}. Tap the WhatsApp button to message us directly.`,
        roman: `Phone / WhatsApp: ${wa}\nEmail: ${info.email}${addr ? `\nPata: ${addr}` : ''}\nOffice ka waqt: ${info.hours}. Seedha message karne ke liye WhatsApp button dabayein.`,
        ur: `فون / واٹس ایپ: ${wa}\nای میل: ${info.email}${addr ? `\nپتہ: ${addr}` : ''}\nدفتر کے اوقات: ${info.hours}۔ براہِ راست پیغام کے لیے واٹس ایپ کا بٹن دبائیں۔`,
      });
    }
    case 'timing':
      return pick(lang, {
        en: `School timings: ${info.hours}. The office is open during school hours — you can visit with your child or call ${wa}.`,
        roman: `School ki timing: ${info.hours}. Office bhi isi waqt khula hota hai — aap bachay ke saath aa sakte hain ya ${wa} par call kar sakte hain.`,
        ur: `اسکول کے اوقات: ${info.hours}۔ دفتر بھی انہی اوقات میں کھلا ہوتا ہے، آپ بچے کے ساتھ آ سکتے ہیں یا ${wa} پر کال کر سکتے ہیں۔`,
      });
    case 'sports': {
      const list = SPORTS.map((s) => s.name).join(', ');
      const listUr = SPORTS.map((s) => s.ur).join('، ');
      return pick(lang, {
        en: `Sport is part of every week at ${info.name}: ${list}. Every child gets PE periods, and the year ends with our Annual Sports Day — races, tug of war and a march-past, with parents invited.`,
        roman: `Har hafte sports hoti hain: ${list}. Har bachay ke PE periods hote hain, aur saal ke aakhir mein Annual Sports Day hota hai — races, rassa kashi aur march-past, parents ko bhi bulaya jata hai.`,
        ur: `ہمارے ہاں ہر ہفتے کھیل ہوتے ہیں: ${listUr}۔ ہر بچے کے پی ای کے پیریڈ ہوتے ہیں اور سال کے آخر میں سالانہ اسپورٹس ڈے ہوتا ہے جس میں والدین کو بھی بلایا جاتا ہے۔`,
      });
    }
    case 'holidays': {
      if (!f.events.length) return pick(lang, {
        en: `No holidays or events are on the school calendar for the next few months yet. Notices are posted on the Notice Board, or ask on WhatsApp: ${wa}.`,
        roman: `Agle kuch mahinon ke liye calendar par abhi koi chutti ya event nahi dala gaya. Notice Board dekhein ya WhatsApp par poochein: ${wa}.`,
        ur: `اگلے چند مہینوں کے لیے ابھی کوئی چھٹی یا تقریب کیلنڈر پر نہیں۔ نوٹس بورڈ دیکھیں یا واٹس ایپ پر پوچھیں: ${wa}۔`,
      });
      const lines = f.events.map((e) => `• ${e.title} — ${fmt(e.start_date)}${e.end_date !== e.start_date ? ` to ${fmt(e.end_date)}` : ''}${e.start_time ? `, ${e.start_time}` : ''}`).join('\n');
      return pick(lang, { en: `Coming up on the school calendar:\n${lines}`, roman: `School calendar par aane wali cheezen:\n${lines}`, ur: `اسکول کیلنڈر پر آنے والی تاریخیں:\n${lines}` });
    }
    case 'notices': {
      if (!f.notices.length) return pick(lang, { en: 'There are no notices right now.', roman: 'Abhi koi notice nahi hai.', ur: 'ابھی کوئی نوٹس نہیں ہے۔' });
      const lines = f.notices.map((n) => `• ${n.title}${n.event_date ? ` (${fmt(n.event_date)})` : ''}`).join('\n');
      return pick(lang, { en: `Latest notices:\n${lines}\nOpen the Notice Board for details.`, roman: `Taaza notices:\n${lines}\nTafseel ke liye Notice Board kholein.`, ur: `تازہ نوٹس:\n${lines}\nتفصیل کے لیے نوٹس بورڈ کھولیں۔` });
    }
    case 'subjects': {
      if (grade && grade >= 1 && grade <= 10) {
        const c = f.classes.find((x) => x.grade === grade);
        const subj = c?.subjects || CLASS_CATALOGUE[grade]?.subjects.join(', ');
        return pick(lang, { en: `Class ${grade} subjects: ${subj}.`, roman: `Class ${grade} ke subjects: ${subj}.`, ur: `جماعت ${grade} کے مضامین: ${subj}۔` });
      }
      return pick(lang, {
        en: 'We teach Class 1 to Class 10: Primary (1–5), Middle (6–8) and Secondary (9–10). Core subjects are English, Urdu, Mathematics and Islamiyat, with Science, Social Studies and Computer added from Class 3, and Physics, Chemistry and Biology in Classes 9–10. Ask me about any class, e.g. "Class 6 subjects".',
        roman: 'Class 1 se 10 tak parhaya jata hai: Primary (1–5), Middle (6–8), Secondary (9–10). English, Urdu, Math aur Islamiyat har class mein, Class 3 se Science, Social Studies aur Computer, aur 9–10 mein Physics, Chemistry, Biology. Kisi bhi class ka poochein, jaise "Class 6 ke subjects".',
        ur: 'جماعت 1 سے 10 تک تعلیم دی جاتی ہے: پرائمری (1–5)، مڈل (6–8)، سیکنڈری (9–10)۔ انگریزی، اردو، ریاضی اور اسلامیات ہر جماعت میں، جماعت 3 سے سائنس، معاشرتی علوم اور کمپیوٹر۔ کسی بھی جماعت کے بارے میں پوچھیں۔',
      });
    }
    case 'teachers':
      return pick(lang, {
        en: 'Every class has its own class teacher, and subjects are taught by qualified teachers. Classes are kept small so teachers can give extra help. Parents can meet teachers at parent–teacher meetings or by appointment through the office.',
        roman: 'Har class ka apna class teacher hota hai aur subjects qualified teachers parhate hain. Classes chhoti rakhi jaati hain taake teacher har bachay par tawajjo de sakein. Parents PTM par ya office se waqt le kar teachers se mil sakte hain.',
        ur: 'ہر جماعت کا اپنا کلاس ٹیچر ہے اور مضامین قابل اساتذہ پڑھاتے ہیں۔ کلاسیں چھوٹی رکھی جاتی ہیں تاکہ ہر بچے پر توجہ دی جا سکے۔ والدین پی ٹی ایم پر اساتذہ سے مل سکتے ہیں۔',
      });
    case 'facilities':
      return pick(lang, {
        en: `Clean, airy classrooms, a science lab, a computer room, a library and a sports ground. For transport or anything not listed here, please ask the office on WhatsApp: ${wa}.`,
        roman: `Saaf aur hawadar classrooms, science lab, computer room, library aur sports ground. Transport ya kisi aur cheez ke liye office se WhatsApp par poochein: ${wa}.`,
        ur: `صاف اور ہوادار کلاس روم، سائنس لیب، کمپیوٹر روم، لائبریری اور کھیل کا میدان۔ ٹرانسپورٹ یا کسی اور سہولت کے لیے دفتر سے واٹس ایپ پر پوچھیں: ${wa}۔`,
      });
    case 'portal':
      return pick(lang, {
        en: 'Students and parents get a login from the school after admission. Click "Login" at the top of the website. Inside you can see attendance, results, homework, fees and download the challan. Forgot your password? Ask the school office to reset it.',
        roman: 'Admission ke baad school student aur parent ko login deta hai. Website ke upar "Login" dabayein. Andar attendance, result, homework, fees aur challan sab milta hai. Password bhool gaye? School office se reset karwa lein.',
        ur: 'داخلے کے بعد اسکول طالب علم اور والدین کو لاگ ان دیتا ہے۔ ویب سائٹ کے اوپر "Login" دبائیں۔ اندر حاضری، نتیجہ، ہوم ورک، فیس اور چالان سب ملتا ہے۔ پاس ورڈ بھول گئے ہوں تو دفتر سے ری سیٹ کروائیں۔',
      });
    case 'results':
      return pick(lang, {
        en: 'There are class tests and two term exams each year. When results are published, students and parents see them in the portal (Results) and can print the report card.',
        roman: 'Saal mein class tests aur do term exams hote hain. Result publish hote hi student aur parent portal mein "Results" mein dekh kar report card print kar sakte hain.',
        ur: 'سال میں کلاس ٹیسٹ اور دو ٹرم امتحان ہوتے ہیں۔ نتیجہ جاری ہوتے ہی طالب علم اور والدین پورٹل میں دیکھ کر رپورٹ کارڈ پرنٹ کر سکتے ہیں۔',
      });
    case 'homework':
      return pick(lang, {
        en: 'Teachers post homework in the portal. Students see it under Homework (with due dates), and parents can check it too.',
        roman: 'Teachers homework portal par daalte hain. Student "Homework" mein due date ke saath dekh sakte hain, aur parents bhi check kar sakte hain.',
        ur: 'اساتذہ ہوم ورک پورٹل پر ڈالتے ہیں۔ طالب علم آخری تاریخ کے ساتھ دیکھ سکتے ہیں اور والدین بھی چیک کر سکتے ہیں۔',
      });
    default:
      return pick(lang, {
        en: `I'm not sure about that one. The school office can help — call or WhatsApp ${wa}. You can also ask me about admissions, timings, classes, sports, holidays or fees.`,
        roman: `Is baare mein mujhe pakka pata nahi. School office madad karega — ${wa} par call ya WhatsApp karein. Aap mujh se admission, timing, classes, sports, chuttiyon ya fees ke baare mein pooch sakte hain.`,
        ur: `اس بارے میں مجھے یقینی معلوم نہیں۔ اسکول کا دفتر مدد کرے گا: ${wa} پر کال یا واٹس ایپ کریں۔ آپ مجھ سے داخلے، اوقات، کلاسوں، کھیلوں، چھٹیوں یا فیس کے بارے میں پوچھ سکتے ہیں۔`,
      });
  }
}

function factsText(db: DB): string {
  const f = schoolFacts(db);
  return [
    `School: ${f.info.name} ("${f.info.tagline}"), Classes 1 to 10 (Primary 1–5, Middle 6–8, Secondary 9–10).`,
    `Phone/WhatsApp: ${f.info.phone}. Email: ${f.info.email}. ${isReal(f.info.address) ? `Address: ${f.info.address}.` : 'Address: not published yet — ask the office.'} Hours: ${f.info.hours}. Today: ${f.today}.`,
    `Admissions: online form on the Admissions page → reference number → "Track application". Office reviews and approves; a seat is not confirmed until approved. B-form/previous result can be attached.`,
    `Fees: depend on class; amounts are NOT published — tell people to ask the office. Challan: login → Fees → Download challan → Download PDF; pay at the bank before the due date to avoid the late fee.`,
    `Sports: ${SPORTS.map((s) => s.name).join(', ')}; weekly PE periods; Annual Sports Day with races, tug of war and a march-past.`,
    `Facilities: classrooms, science lab, computer room, library, sports ground. Transport: not listed — ask the office.`,
    `Portals: students/parents get a login after admission (attendance, results, homework, fees, challan). Forgot password → office resets it.`,
    `Subjects by class: ${f.classes.map((c) => `Class ${c.grade}: ${c.subjects}`).join(' | ')}.`,
    `Upcoming calendar: ${f.events.length ? f.events.map((e) => `${e.title} ${e.start_date}${e.end_date !== e.start_date ? `–${e.end_date}` : ''}`).join('; ') : 'nothing scheduled yet'}.`,
    `Latest notices: ${f.notices.map((n) => n.title).join('; ') || 'none'}.`,
  ].join('\n');
}

async function askClaude(db: DB, message: string, history: { role: 'user' | 'assistant'; content: string }[], lang: Lang): Promise<string | null> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  const langRule = lang === 'ur' ? 'Reply in Urdu script.' : lang === 'roman' ? 'Reply in Roman Urdu (Urdu written in English letters).' : 'Reply in simple English.';
  const system = `You are "Aapa", the friendly helper on the website of a school in Pakistan. Answer questions from parents, students and visitors using ONLY the facts below. Keep replies short (2–6 sentences or a short list), warm and polite. ${langRule} If the answer is not in the facts (fee amounts, transport, uniforms, staff names, anything private about a student), say you are not sure and suggest calling or WhatsApping the office. Never invent numbers, dates or policies. Never ask for or discuss passwords or private student records.\n\nFACTS:\n${factsText(db)}`;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal: ctrl.signal,
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: process.env.ASSISTANT_MODEL || 'claude-haiku-5-5', max_tokens: 500, system, messages: [...history.slice(-8), { role: 'user', content: message }] }),
    });
    clearTimeout(timer);
    if (!res.ok) { console.warn('[assistant] AI request failed', res.status); return null; }
    const data: any = await res.json();
    const text = (data.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('').trim();
    return text || null;
  } catch (e) {
    console.warn('[assistant] AI request error', (e as Error).message);
    return null;
  }
}

export async function answer(db: DB, message: string, opts: { lang?: string; history?: unknown } = {}): Promise<AssistantReply> {
  const lang = detectLang(message, opts.lang);
  const history = Array.isArray(opts.history)
    ? (opts.history as any[]).filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string').map((m) => ({ role: m.role, content: String(m.content).slice(0, 1000) }))
    : [];
  // the AI API needs alternating turns that start with the user
  while (history.length && history[0].role !== 'user') history.shift();
  const ai = await askClaude(db, message, history as any, lang);
  const phone = schoolInfo(db).phone;
  return { reply: ai ?? builtIn(db, message, lang), lang, suggestions: SUGGEST[lang].slice(0, 4), whatsapp: whatsappUrl(phone), source: ai ? 'ai' : 'built-in' };
}

