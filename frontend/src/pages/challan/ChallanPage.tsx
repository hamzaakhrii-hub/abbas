// Printable fee challan (Bank / School / Student copies). "Download PDF" uses the browser's print → Save as PDF.
import { useEffect } from 'react';
import { LuArrowLeft, LuDownload, LuPrinter, LuInfo } from 'react-icons/lu';
import { useApi } from '../../lib/hooks';
import { useLocation } from '../../lib/router';
import { useAuth } from '../../lib/auth';
import { fmtDate, money } from '../../lib/format';
import { Alert, Button, ErrorNote, Loader, cx } from '../../components/ui';
import { LogoMark } from '../../components/brand';

export interface Challan {
  challan_no: string; issue_date: string; due_date: string; valid_until: string; status: string; title: string; period: string; session: string;
  student: { id: number; name: string; father: string; class_name: string; roll_no: number; admission_no: string; phone: string };
  items: { label: string; amount: number }[];
  total: number; discount: number; paid: number; payable: number; late_fee: number; payable_after_due: number; amount_in_words: string;
  bank: { name: string; account_title: string; account_no: string; branch: string };
  instructions: string;
  school: { phone: string; email: string; address: string };
}

const COPIES = ['Bank Copy', 'School Copy', 'Student Copy'];
const monthName = (p: string) => new Date(p + '-01T00:00:00').toLocaleString('en-GB', { month: 'long', year: 'numeric' });

function Row({ k, v, strong }: { k: string; v: React.ReactNode; strong?: boolean }) {
  return <div className="flex justify-between gap-2 border-b border-dotted border-slate-300 py-[3px]"><span className="text-slate-500">{k}</span><span className={cx('text-right', strong && 'font-bold text-navy')}>{v}</span></div>;
}

function Copy({ c, label }: { c: Challan; label: string }) {
  const paid = c.status === 'paid';
  return (
    <div className="relative flex flex-col rounded-md border border-slate-400 bg-white p-3 text-[10.5px] leading-snug text-slate-800">
      {paid && <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-12 rounded-lg border-4 border-green-600 px-4 py-1 font-display text-3xl font-extrabold text-green-600 opacity-70">PAID</div>}
      <div className="flex items-center gap-2 border-b-2 border-brand pb-2">
        <LogoMark className="size-9 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="font-display text-[13px] leading-tight font-bold text-navy">Abbas Public School</p>
          <p className="text-[9px] text-slate-500">{c.school.address}</p>
        </div>
        <span className="rounded bg-navy px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-white uppercase">{label}</span>
      </div>

      <div className="mt-2 rounded bg-sky-50 p-1.5">
        {c.bank.name && <p className="font-semibold text-navy">{c.bank.name}</p>}
        <p>Account Name: <strong>{c.bank.account_title}</strong></p>
        <p>Account No: <strong className="font-mono">{c.bank.account_no}</strong></p>
        {c.bank.branch && <p>Branch: {c.bank.branch}</p>}
      </div>

      <div className="mt-2">
        <Row k="Challan No." v={<span className="font-mono font-semibold">{c.challan_no}</span>} />
        <Row k="Issue Date" v={fmtDate(c.issue_date)} />
        <Row k="Due Date" v={<strong className="text-red-700">{fmtDate(c.due_date)}</strong>} />
        <Row k="Fee Month" v={monthName(c.period)} />
      </div>

      <div className="mt-2">
        <Row k="Student" v={<strong>{c.student.name}</strong>} />
        <Row k="Father / Guardian" v={c.student.father} />
        <Row k="Class / Roll No." v={`${c.student.class_name} · ${c.student.roll_no}`} />
        <Row k="Admission No." v={c.student.admission_no} />
      </div>

      <table className="mt-2 w-full border-collapse">
        <thead><tr className="bg-slate-100"><th className="border border-slate-300 px-1.5 py-1 text-left">Description</th><th className="border border-slate-300 px-1.5 py-1 text-right">Amount (Rs)</th></tr></thead>
        <tbody>
          {c.items.map((it, i) => <tr key={i}><td className="border border-slate-300 px-1.5 py-[3px]">{it.label}</td><td className="border border-slate-300 px-1.5 py-[3px] text-right">{Math.round(it.amount).toLocaleString('en-PK')}</td></tr>)}
          {c.discount > 0 && <tr><td className="border border-slate-300 px-1.5 py-[3px]">Less: Discount / Concession</td><td className="border border-slate-300 px-1.5 py-[3px] text-right">−{Math.round(c.discount).toLocaleString('en-PK')}</td></tr>}
          {c.paid > 0 && <tr><td className="border border-slate-300 px-1.5 py-[3px]">Less: Already Paid</td><td className="border border-slate-300 px-1.5 py-[3px] text-right">−{Math.round(c.paid).toLocaleString('en-PK')}</td></tr>}
          <tr className="bg-sky-50 font-bold"><td className="border border-slate-300 px-1.5 py-1">Payable by Due Date</td><td className="border border-slate-300 px-1.5 py-1 text-right">{Math.round(c.payable).toLocaleString('en-PK')}</td></tr>
          {c.late_fee > 0 && c.payable > 0 && <tr className="font-semibold text-red-700"><td className="border border-slate-300 px-1.5 py-[3px]">Payable after Due Date</td><td className="border border-slate-300 px-1.5 py-[3px] text-right">{Math.round(c.payable_after_due).toLocaleString('en-PK')}</td></tr>}
        </tbody>
      </table>
      <p className="mt-1.5 italic">{c.amount_in_words}</p>

      <div className="mt-auto pt-5">
        <div className="grid grid-cols-2 gap-4 text-center text-[9px] text-slate-500">
          <div className="border-t border-slate-400 pt-1">Depositor’s Signature</div>
          <div className="border-t border-slate-400 pt-1">Bank Officer / Stamp</div>
        </div>
        <p className="mt-2 text-[8.5px] text-slate-500">Valid until {fmtDate(c.valid_until)}. {c.instructions}</p>
        {c.school.phone && <p className="text-[8.5px] text-slate-500">Queries: {c.school.phone}{c.school.email && ` · ${c.school.email}`}</p>}
      </div>
    </div>
  );
}

export function ChallanSheet({ c }: { c: Challan }) {
  return (
    <section className="challan-sheet mx-auto grid w-full max-w-[1120px] grid-cols-1 gap-3 md:grid-cols-3 print:grid-cols-3">
      {COPIES.map((l) => <Copy key={l} c={c} label={l} />)}
    </section>
  );
}

export function ChallanPage({ id }: { id?: number }) {
  const { search } = useLocation();
  const { user } = useAuth();
  const batch = !id;
  const q = new URLSearchParams();
  for (const k of ['class_id', 'period', 'unpaid']) { const v = search.get(k); if (v) q.set(k, v); }
  const { data, loading, error } = useApi<Challan | Challan[]>(batch ? `/api/admin/challans?${q}` : `/api/challan/${id}`);
  const list: Challan[] = !data ? [] : Array.isArray(data) ? data : [data];
  const back = user ? `/${user.role}/fees` : '/login';
  const save = () => window.print();
  // A4-landscape print rules apply only while a challan page is open (CSP allows same-origin stylesheets).
  useEffect(() => {
    const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/challan-print.css' });
    document.head.appendChild(link);
    return () => link.remove();
  }, []);

  return (
    <div className="min-h-screen bg-slate-100 print:min-h-0 print:bg-white">
      <div className="no-print sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
          <a href={back} onClick={(e) => { if (history.length > 1) { e.preventDefault(); history.back(); } }} className="inline-flex items-center gap-1.5 text-sm font-medium text-brand"><LuArrowLeft /> Back</a>
          <h1 className="font-display font-semibold text-navy">{batch ? `Fee challans (${list.length})` : 'Fee challan'}</h1>
          <div className="ml-auto flex gap-2">
            <Button variant="outline" icon={LuPrinter} onClick={save} disabled={!list.length}>Print</Button>
            <Button icon={LuDownload} onClick={save} disabled={!list.length}>Download PDF</Button>
          </div>
        </div>
        <div className="mx-auto max-w-[1120px] px-4 pb-3">
          <p className="text-xs text-slate-500"><LuInfo className="mr-1 inline align-[-2px]" />To download, press <strong>Download PDF</strong> and choose <strong>“Save as PDF”</strong> as the printer. Use A4 paper, landscape.</p>
        </div>
      </div>
      <main id="challan-area" className="space-y-6 p-4 print:space-y-0 print:p-0">
        {loading && <Loader label="Preparing challan…" />}
        <div className="mx-auto max-w-xl"><ErrorNote error={error} /></div>
        {!loading && batch && !list.length && <div className="mx-auto max-w-xl"><Alert>No challans match these filters.</Alert></div>}
        {list.map((c) => <ChallanSheet key={c.challan_no} c={c} />)}
      </main>
    </div>
  );
}
