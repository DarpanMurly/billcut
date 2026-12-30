import { generateStructuredJson } from './geminiClient.js';

export async function generateRecoveryPack(input) {
  const { jurisdiction = 'GLOBAL', tier = 'SOLO', targetName = 'Hospital Billing Dept', refCode = 'ACCT-2026-01', claimantName = 'Patient Name', incidentDate = '2026-12-10', regime = 'US_NSA', claimAmountText = '$3,200 Est. Overcharge Cut' } = input;
  const isIndia = jurisdiction === 'IN';
  const currency = isIndia ? 'INR' : 'USD';
  const unlockPrice = isIndia ? (tier === 'PRIORITY' ? 699 : 299) : (tier === 'PRIORITY' ? 49 : 19);
  const today = new Date().toISOString().slice(0, 10);

  const aiBrief = await generateStructuredJson({
    prompt: `Medical billing advocate advising ${claimantName} on disputing a bill from ${targetName} (Acct ${refCode}, service date ${incidentDate}) under ${regime} targeting ${claimAmountText}. Return JSON with escalationSummary (3 crisp sentences) and tacticalTips (4 specific tactics).`,
    schema: { type: 'object', properties: { escalationSummary: { type: 'string' }, tacticalTips: { type: 'array', items: { type: 'string' } } }, required: ['escalationSummary', 'tacticalTips'] },
  });

  const summary = aiBrief?.escalationSummary || `Request an itemized CPT/MRP statement with a written 60-day collections hold from ${targetName}, flag statutory No Surprises Act / non-medical consumable errors, and counter with a 35%–45% prompt-pay cash settlement.`;
  const tips = aiBrief?.tacticalTips?.length ? aiBrief.tacticalTips : [
    'Never pay a summary hospital invoice — always demand the itemized CPT/HCPCS or MRP-wise drug/consumable breakup first.',
    'Check if the hospital is a US 501(c)(3) nonprofit — federal law (IRC § 501(r)) requires Financial Assistance / Charity Care discounts before collections!',
    'Invoke the No Surprises Act immediately for any out-of-network ER or ancillary doctor bill at an in-network hospital.',
    'Offer a single lump-sum prompt-pay settlement at 50%–60% of the audited Medicare/CGHS rate.',
  ];

  const documents = [
    {
      id: 'itemized-audit-dispute',
      title: '1. Formal Line-Item Medical Bill Audit & Overcharge Dispute Letter',
      filename: 'hospital-bill-audit-dispute.md',
      category: 'STEP 1 — BILLING AUDIT',
      content: `# Formal Medical Bill Audit, Coding Review & Collections Hold Notice
**Date:** ${today} | **Patient:** ${claimantName} | **Facility:** ${targetName} | **Account Ref:** ${refCode} | **Service Date:** ${incidentDate}
**Governing Standards:** ${isIndia ? 'Charter of Patients Rights, NPPA Price Ceilings & Consumer Protection Act, 2019' : 'US No Surprises Act (42 U.S.C. § 300gg-111), IRC § 501(r) & Fair Billing Standards'}

To: Patient Financial Services / Billing Audit Supervisor, ${targetName}

1. **Itemized Coding Audit Requested:** Supply the complete CPT/HCPCS & ICD-10 (or MRP-wise pharmacy/consumables) statement for Account ${refCode}.
2. **Disputed Overcharges (${claimAmountText}):** Please remove duplicate line items, unbundled tray/supply charges, upcoded ER visit levels, and any unlawful out-of-network balance bills or bulk unitemized consumables.
3. **Mandatory Billing Hold:** Confirm a 60-day collections & credit-reporting hold while this formal dispute is audited.`,
    },
    {
      id: 'cms-regulator-dossier',
      title: '2. CMS No Surprises Help Desk / PPDR / India NCH 1915 Filing Dossier',
      filename: 'regulator-medical-billing-complaint.md',
      category: 'REGULATOR ESCALATION',
      content: `# Regulatory Billing Complaint Dossier — ${targetName} (${refCode})
**Submit at:** ${isIndia ? 'National Consumer Helpline (1915) / State Clinical Establishments Portal' : 'https://www.cms.gov/medical-bill-rights (CMS No Surprises Help Desk: 1-800-985-3059)'}

${summary}

## Key Tactics
${tips.map((t, i) => `${i + 1}. ${t}`).join('\n')}`,
    },
    {
      id: 'prompt-pay-script',
      title: '3. 40% Lump-Sum Prompt-Pay & Nonprofit Charity Care Negotiation Script',
      filename: 'cash-pay-negotiation-script.md',
      category: 'SETTLEMENT SCRIPT',
      content: `# Hospital Billing Supervisor Call & Email Settlement Script
> "Hello, I am calling regarding Account ${refCode} for ${claimantName} (${targetName}). I have audited the itemized statement and identified disputed line items totaling ${claimAmountText}. Before escalating to ${isIndia ? 'the Medical Superintendent & Consumer Helpline' : 'CMS No Surprises Help Desk / Financial Assistance review'}, I am prepared to settle the valid balance **today in full** for a 40% prompt-pay discount if you send a written Zero-Balance Confirmation letter."`,
    },
    {
      id: 'collections-shield',
      title: '4. Debt-Collection Pause & Credit-Bureau Medical Debt Protection Notice',
      filename: 'collections-pause-notice.md',
      category: 'CREDIT PROTECTION',
      content: `# Notice of Active Medical Billing Dispute & Collections Hold
**Account:** ${refCode} | **Patient:** ${claimantName} | **Date:** ${today}
This account is formally disputed in writing. Do not assign to third-party collections or furnish negative credit reporting while itemized coding and statutory compliance audits are pending.`,
    },
    {
      id: 'audit-checklist',
      title: '5. Itemized Coding, EOB & Good Faith Estimate Evidence Checklist',
      filename: 'medical-bill-audit-checklist.md',
      category: 'EVIDENCE PACK',
      content: `# BillCut Audit Evidence Packet — ${refCode}
1. **Summary Bill vs. Itemized CPT/MRP Bill** side-by-side comparison.
2. **Insurer EOB (Explanation of Benefits)** or Cashless Approval Sheet.
3. **Good Faith Estimate (GFE)** or Pre-Admission Package Estimate (triggers >$400 PPDR dispute in the US!).
4. **Copy of Written Audit Demand** sent ${today}.
5. **Call Log** (date, representative name, reference number, settlement offer).`,
    },
  ];

  return { pack: { escalationSummary: summary, tacticalTips: tips, documents }, unlockPrice, currency, engineUsed: aiBrief ? 'GEMINI_35_FLASH_LITE_PLUS_BILLCUT' : 'STATUTORY_BILLCUT_ENGINE' };
}
