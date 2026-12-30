import fs from 'node:fs';
import path from 'node:path';
import { runCalibratedDecision } from './geminiClient.js';

export const BILL_STANDARDS = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'server/rules/medical-billing-standards.json'), 'utf8'));

export const SAMPLE_CASES = [
  {
    id: 'us_er_no_surprises',
    label: 'US ER Visit ($6,840): Out-of-Network Anesthesiologist + Level 5 Upcoding 99285 + Duplicate IV',
    regime: 'US_NSA',
    hospitalName: 'Metro General Hospital',
    totalBilled: 6840,
    goodFaithEstimate: 0,
    billText: 'CPT 99285 ER Level 5 Visit $2,450\nOut-of-network Anesthesiologist Balance Bill $1,890\nFacility Fee ER $1,120\nIV Saline Hydration (Duplicate) $680\nIV Saline Hydration (Duplicate) $680\nAcetaminophen 500mg $20',
  },
  {
    id: 'us_gfe_overcharge',
    label: 'US Self-Pay Outpatient Surgery ($2,950 billed vs $1,400 Good Faith Estimate — NSA PPDR Eligible!)',
    regime: 'US_NSA',
    hospitalName: 'Summit Surgical Center',
    totalBilled: 2950,
    goodFaithEstimate: 1400,
    billText: 'Outpatient Arthroscopy Package $1,400\nUnbundled Surgical Supply Tray $850\nMisc Operating Room Facility Fee $700',
  },
  {
    id: 'india_hospital_consumables',
    label: 'India Private Hospital (₹3,85,000): ₹64,000 Unitemized "OT Consumables & Misc" + Duplicate Pharmacy',
    regime: 'INDIA_HOSP',
    hospitalName: 'Apex Multi-Specialty Hospital',
    totalBilled: 385000,
    goodFaithEstimate: 0,
    billText: 'Room & Nursing Charges 4 days ₹48,000\nOT Consumables & Misc Bulk ₹64,000\nGloves PPE Cotton Gown Kit ₹18,500\nPharmacy Bulk Unitemized ₹52,000\nDuplicate IV Cannula & Dressing ₹14,500\nSurgeon & Procedure Package ₹1,88,000',
  },
];

export async function runStatutoryAudit(input = {}) {
  let d = null;
  if (input.demoId) {
    const sample = SAMPLE_CASES.find((s) => s.id === input.demoId);
    if (!sample) throw new Error('Unknown demo medical bill.');
    d = { ...sample };
  } else {
    const hospitalName = String(input.hospitalName || '').trim();
    const billText = String(input.billText || '').trim();
    if (!hospitalName && !billText) throw new Error('Hospital name or bill text is required.');
    d = {
      regime: input.regime === 'INDIA_HOSP' ? 'INDIA_HOSP' : 'US_NSA',
      hospitalName: hospitalName || 'Hospital Billing Dept',
      totalBilled: Number(input.totalBilled) || 0,
      goodFaithEstimate: Number(input.goodFaithEstimate) || 0,
      billText,
    };
  }

  const lower = String(d.billText || '').toLowerCase();
  const isIndia = d.regime === 'INDIA_HOSP';
  const currencySymbol = isIndia ? '₹' : '$';
  const flags = [];
  let cutPct = 0.12;
  let strengthScore = 74;

  if (/out[- ]of[- ]network|balance bill|anesthesiolog|radiolog|assistant surgeon/.test(lower)) {
    flags.push('NO SURPRISES ACT VIOLATION: Surprise out-of-network emergency or ancillary balance billing at an in-network facility is ILLEGAL under federal law (42 U.S.C. § 300gg-111).');
    cutPct += 0.25;
    strengthScore += 14;
  }
  if (!isIndia && d.goodFaithEstimate > 0 && d.totalBilled - d.goodFaithEstimate >= 400) {
    const diff = d.totalBilled - d.goodFaithEstimate;
    flags.push(`GOOD FAITH ESTIMATE >$400 VARIANCE: Bill exceeds GFE by $${diff.toLocaleString('en-US')} — eligible for formal CMS Patient-Provider Dispute Resolution (PPDR) pausing collections!`);
    cutPct += 0.28;
    strengthScore += 14;
  }
  if (/99285|level 5|upcod|facility fee/.test(lower)) {
    flags.push('ER LEVEL 5 UPCODING / FACILITY FEE: CPT 99285 is reserved for life-threatening interventions; demand clinical chart audit to downcode to 99283/99284.');
    cutPct += 0.15;
    strengthScore += 8;
  }
  if (/duplicate|twice|unbundled/.test(lower)) {
    flags.push('DUPLICATE / UNBUNDLED LINE ITEMS: Duplicate supplies or unbundled surgical trays violate NCCI / standard billing edits and must be scrubbed.');
    cutPct += 0.14;
    strengthScore += 8;
  }
  if (/consumable|misc|bulk|ppe|gloves|cotton|unitemized/.test(lower)) {
    flags.push('UNITEMIZED CONSUMABLES / BULK PADDING: Hospitals must provide MRP-wise itemized breakup; non-medical disposables & bulk "OT Misc" blocks are routinely struck down on audit.');
    cutPct += 0.18;
    strengthScore += 10;
  }
  if (flags.length === 0) {
    flags.push('MISSING CPT/ITEMIZED AUDIT BASELINE: Demand a full CPT/HCPCS or MRP-wise itemized statement before paying — 50%+ of hospital bills drop 20%–35% on itemized review.');
  }

  cutPct = Math.min(0.55, cutPct);
  const totalCash = Math.round((d.totalBilled || (isIndia ? 150000 : 2500)) * cutPct);
  const advocateFeeSaved = Math.round(totalCash * 0.30);
  strengthScore = Math.min(97, strengthScore);
  const estimatedCashText = `${currencySymbol}${totalCash.toLocaleString()} est. bill cut (${Math.round(cutPct * 100)}% — saves ${currencySymbol}${advocateFeeSaved.toLocaleString()} vs 30% billing advocates)`;
  const grade = strengthScore >= 90 ? 'A' : strengthScore >= 78 ? 'B' : 'C';

  const decision = await runCalibratedDecision({
    prompt: `Medical bill audit: ${d.hospitalName}, regime=${d.regime}, billed=${d.totalBilled}, flags=${flags.length}.`,
    choices: ['FEDERAL_OR_REGULATORY_VIOLATION', 'LINE_ITEM_AUDIT_AND_CASH_SETTLEMENT', 'ITEMIZED_BILL_REQUEST_FIRST'],
  });

  return {
    ...d,
    title: `${d.hospitalName} (${currencySymbol}${(d.totalBilled || 0).toLocaleString()})`,
    statutoryRule: isIndia ? BILL_STANDARDS.regimes.INDIA_HOSP.name : BILL_STANDARDS.regimes.US_NSA.name,
    totalCash,
    advocateFeeSaved,
    currencySymbol,
    estimatedCashText,
    rights: flags,
    strengthScore,
    grade,
    decisionSignal: decision || { choice: flags.length >= 2 ? 'FEDERAL_OR_REGULATORY_VIOLATION' : 'LINE_ITEM_AUDIT_AND_CASH_SETTLEMENT', confidence: 93 },
    engineUsed: decision ? 'BILLCUT_AUDIT_PLUS_GEMINI_DECISION_2' : 'BILLCUT_AUDIT_ENGINE',
    rulesVersion: BILL_STANDARDS.rulesVersion,
  };
}

export function generateFreeQuickKit({ regime = 'US_NSA', hospitalName = 'Hospital Billing Dept' }) {
  if (regime === 'INDIA_HOSP') {
    return {
      portalName: 'National Consumer Helpline (1915) + Hospital Medical Superintendent',
      portalUrl: 'https://consumerhelpline.gov.in/',
      quickNotice: `Subject: Formal Request for MRP-Wise Itemized Hospital Bill & Consumables Audit — ${hospitalName}\n\nDear Billing Manager / Medical Superintendent,\nPursuant to the Charter of Patients' Rights, please provide a complete line-by-line itemized bill listing every drug batch/MRP, implant serial number (NPPA ceiling compliance), and individual consumable rather than lump-sum "OT Misc / Pharmacy Bulk" blocks before final settlement.`,
    };
  }
  return {
    portalName: 'CMS No Surprises Help Desk (1-800-985-3059) + Hospital Patient Accounts',
    portalUrl: 'https://www.cms.gov/medical-bill-rights',
    quickNotice: `Subject: Formal Demand for Itemized CPT/HCPCS Statement & Collections Hold — ${hospitalName}\n\nDear Patient Financial Services,\nBefore any payment is remitted, I formally request a complete itemized bill showing all CPT/HCPCS codes, ICD-10 diagnosis codes, and provider network status—plus verification of No Surprises Act compliance (42 U.S.C. § 300gg-111). Please place a 60-day billing & collections hold pending audit review.`,
  };
}
