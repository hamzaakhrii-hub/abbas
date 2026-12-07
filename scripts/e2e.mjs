// Browser smoke test: signs in as each role through the real login form, visits every portal page,
// and fails on JavaScript errors or failed API calls. Also checks role isolation in the browser.
// Usage: npm run test:e2e  (server must be running; BASE_URL defaults to http://localhost:3000)
// Set SHOTS_DIR to save screenshots.
import { chromium } from 'playwright';
import fs from 'node:fs';

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const SHOTS = process.env.SHOTS_DIR;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

const ROLES = {
  admin: { pass: 'Admin@2026', pages: ['', '/students', '/teachers', '/parents', '/admissions', '/classes', '/attendance', '/exams', '/marks', '/homework', '/materials', '/timetable', '/fees', '/reports', '/announcements', '/messages', '/gallery', '/automation', '/activity', '/settings', '/profile', '/students/1'] },
  teacher: { pass: 'Teacher@2026', pages: ['', '/classes', '/attendance', '/homework', '/marks', '/results', '/materials', '/timetable', '/notices', '/profile'] },
  student: { pass: 'Student@2026', pages: ['', '/attendance', '/results', '/homework', '/materials', '/timetable', '/fees', '/notices', '/me', '/profile'] },
  parent: { pass: 'Parent@2026', pages: ['', '/attendance', '/results', '/homework', '/fees', '/feedback', '/notices', '/profile'] },
};
const PUBLIC = ['/', '/about', '/academics', '/classes', '/classes/5', '/admissions', '/notices', '/gallery', '/contact', '/privacy', '/login'];

const browser = await chromium.launch();
let failures = 0;
const fail = (m) => { failures++; console.log('  ✗', m); };

async function newPage(viewport = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(`JS error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|ERR_TUNNEL|ERR_NAME|net::ERR/.test(m.text() + (m.location()?.url ?? ''))) problems.push(`console: ${m.text()}`); });
  page.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 400) problems.push(`API ${r.status()} ${r.request().method()} ${r.url().replace(BASE, '')}`); });
  return { ctx, page, problems };
}

async function settle(page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(350);
}

console.log('Public pages');
{
  const { ctx, page, problems } = await newPage();
  for (const p of PUBLIC) {
    await page.goto(BASE + p);
    await settle(page);
    const h1 = await page.locator('h1, h2').first().textContent().catch(() => null);
    if (!h1) fail(`${p}: no heading rendered`);
    if (SHOTS && ['/', '/admissions', '/login'].includes(p)) await page.screenshot({ path: `${SHOTS}/public${p.replace(/\//g, '_') || '_home'}.png`, fullPage: p !== '/' });
  }
  problems.length ? problems.forEach(fail) : console.log(`  ✓ ${PUBLIC.length} pages rendered without errors`);
  await ctx.close();
}

for (const [role, cfg] of Object.entries(ROLES)) {
  console.log(`\n${role} portal`);
  const { ctx, page, problems } = await newPage();
  await page.goto(`${BASE}/login`);
  await page.fill('#username', role);
  await page.fill('#password', cfg.pass);
  await page.click('button[type=submit]');
  await page.waitForURL(`${BASE}/${role}`, { timeout: 8000 }).catch(() => fail(`login did not redirect to /${role}`));
  for (const p of cfg.pages) {
    await page.goto(`${BASE}/${role}${p}`);
    await settle(page);
    const title = await page.locator('main h1').first().textContent({ timeout: 4000 }).catch(() => null);
    if (!title) fail(`/${role}${p}: page heading missing`);
    if (SHOTS && ['', '/attendance', '/results', '/fees', '/timetable', '/students', '/admissions', '/exams', '/homework'].includes(p)) await page.screenshot({ path: `${SHOTS}/${role}${p.replace(/\//g, '_') || '_home'}.png` });
  }
  // Role isolation: another portal must bounce back to own home.
  const other = role === 'admin' ? 'student' : 'admin';
  await page.goto(`${BASE}/${other}`);
  await settle(page);
  if (!page.url().endsWith(`/${role}`)) fail(`visiting /${other} as ${role} was not redirected (at ${page.url()})`);
  const expected403 = (s) => s.includes('API 403');
  const real = problems.filter((s) => !expected403(s));
  real.length ? real.forEach(fail) : console.log(`  ✓ ${cfg.pages.length} pages rendered without errors; cross-portal access redirected`);
  await ctx.close();
}

// Mobile layout check
console.log('\nMobile');
{
  const { ctx, page, problems } = await newPage({ width: 390, height: 844 });
  await page.goto(BASE + '/');
  await settle(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 2) fail(`homepage overflows horizontally by ${overflow}px on mobile`);
  await page.click('button[aria-label="Open menu"]');
  await page.waitForTimeout(400);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/mobile_menu.png` });
  await page.goto(`${BASE}/login`);
  await page.fill('#username', 'student');
  await page.fill('#password', 'Student@2026');
  await page.click('button[type=submit]');
  await page.waitForURL(`${BASE}/student`);
  await settle(page);
  const o2 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (o2 > 2) fail(`student dashboard overflows horizontally by ${o2}px on mobile`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/mobile_student.png`, fullPage: true });
  problems.length ? problems.forEach(fail) : console.log('  ✓ no horizontal overflow; menu opens');
  // app-style navigation: bottom tabs, "More" sheet, back button
  await page.click('nav[aria-label="Main"] >> text=Results');
  await page.waitForURL(`${BASE}/student/results`);
  await page.click('nav[aria-label="Main"] >> text=More');
  await page.waitForTimeout(400);
  await page.click('[role=dialog][aria-label="All features"] >> text=Calendar');
  await page.waitForURL(`${BASE}/student/calendar`);
  await page.click('button[aria-label="Back"]');
  await page.waitForURL(`${BASE}/student/results`);
  console.log('  ✓ bottom tabs, More sheet and back button work');
  await ctx.close();
}

// Interactive flows through the real UI (buttons, forms, modals)
console.log('\nUI flows');
async function signIn(page, u, p) {
  await page.goto(`${BASE}/login`);
  await page.fill('#username', u); await page.fill('#password', p);
  await page.click('button[type=submit]');
  await page.waitForURL(new RegExp(`/${u}$`));
}
const toastText = (page) => page.locator('[aria-live=polite] p').last().textContent({ timeout: 6000 });
{
  const { ctx, page, problems } = await newPage();
  // 1. Public admission form
  await page.goto(`${BASE}/admissions`);
  await page.click('form[aria-label="Admission application form"] button[type=submit]');
  const errs = await page.locator('[role=alert]').count();
  if (errs < 5) fail(`client-side validation showed only ${errs} errors on empty submit`); else console.log(`  ✓ empty admission form shows ${errs} validation errors`);
  const form = page.locator('form[aria-label="Admission application form"]');
  await form.getByLabel('Student full name').fill('Ayaan Raza');
  await form.getByLabel('Date of birth').fill('2017-04-12');
  await form.getByLabel('Gender').selectOption('male');
  await form.getByLabel('Admission class').selectOption('3');
  await form.getByLabel('Father’s or guardian’s name').fill('Kamran Raza');
  await form.getByLabel('Phone number').fill('0321-5556677');
  await form.getByLabel('Residential address').fill('House 12, Street 4, Sample Town');
  await form.locator('input[type=checkbox]').check();
  await form.locator('button[type=submit]').click();
  const ref = await page.getByTestId('reference').textContent({ timeout: 8000 }).catch(() => null);
  if (!ref) fail('admission submission did not show a reference number'); else console.log(`  ✓ admission submitted → ${ref}`);
  if (ref) {
    await page.locator('#track input').first().fill(ref);
    await page.locator('#track input').nth(1).fill('0321-5556677');
    await page.locator('#track button[type=submit]').click();
    const st = await page.locator('#track').getByText('Pending').first().waitFor({ timeout: 6000 }).then(() => true).catch(() => false);
    st ? console.log('  ✓ tracker shows Pending status') : fail('tracker did not show status');
  }
  // 2. Teacher saves attendance
  await signIn(page, 'teacher', 'Teacher@2026');
  await page.goto(`${BASE}/teacher/attendance`);
  await settle(page);
  await page.locator('label[title=Absent]').first().click();
  await page.getByRole('button', { name: 'Save attendance' }).click();
  const t1 = await toastText(page).catch(() => '');
  /Attendance saved/.test(t1) ? console.log(`  ✓ teacher saved attendance (“${t1}”)`) : fail(`attendance save toast missing (${t1})`);
  // 3. Teacher creates homework
  await page.goto(`${BASE}/teacher/homework`);
  await settle(page);
  await page.getByRole('button', { name: 'New homework' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Class').selectOption({ index: 1 });
  await dlg.getByLabel('Subject').selectOption({ index: 1 });
  await dlg.getByLabel('Title').fill('E2E reading log');
  const d = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10);
  await dlg.getByLabel('Due date').fill(d);
  await dlg.getByRole('button', { name: 'Create' }).click();
  const t2 = await toastText(page).catch(() => '');
  /created/.test(t2) ? console.log('  ✓ teacher created homework') : fail(`homework create failed (${t2})`);
  await page.getByRole('button', { name: /Ms\. Ayesha|AK/ }).first().click().catch(() => {});
  await ctx.close();
}
{
  const { ctx, page } = await newPage();
  // 4. Student submits homework
  await signIn(page, 'student', 'Student@2026');
  await page.goto(`${BASE}/student/homework`);
  await settle(page);
  const btn = page.getByRole('button', { name: 'Submit work' }).first();
  if (await btn.isVisible().catch(() => false)) {
    await btn.click();
    await page.getByRole('dialog').getByLabel('Your answer').fill('I read two chapters and wrote a summary.');
    await page.getByRole('dialog').getByRole('button', { name: 'Submit' }).click();
    const t = await toastText(page).catch(() => '');
    /ubmitted/.test(t) ? console.log('  ✓ student submitted homework') : fail(`homework submit failed (${t})`);
  } else fail('no Submit work button for student');
  await ctx.close();
}
{
  const { ctx, page } = await newPage();
  // 5. Admin records a fee payment and publishes an announcement
  await signIn(page, 'admin', 'Admin@2026');
  await page.goto(`${BASE}/admin/fees?status=overdue`);
  await settle(page);
  await page.getByRole('button', { name: 'Record payment' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Record payment' }).click();
  const t = await toastText(page).catch(() => '');
  /Receipt RCP-/.test(t) ? console.log(`  ✓ admin recorded payment (“${t}”)`) : fail(`payment failed (${t})`);
  await page.goto(`${BASE}/admin/announcements`);
  await settle(page);
  await page.getByRole('button', { name: 'New announcement' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Title').fill('E2E test notice');
  await dlg.getByLabel('Message').fill('This notice was published by the automated browser test.');
  await dlg.getByRole('button', { name: 'Publish' }).click();
  const t2 = await toastText(page).catch(() => '');
  /notified/.test(t2) ? console.log(`  ✓ admin published announcement (“${t2}”)`) : fail(`announcement failed (${t2})`);
  await page.goto(`${BASE}/notices`);
  await settle(page);
  (await page.getByText('E2E test notice').first().waitFor({ timeout: 6000 }).then(() => true).catch(() => false)) ? console.log('  ✓ notice appears on the public notice board') : fail('notice not on public board');
  await ctx.close();
}

await browser.close();
console.log(failures ? `\n${failures} problem(s) found` : '\nAll browser checks passed');
process.exit(failures ? 1 : 0);
