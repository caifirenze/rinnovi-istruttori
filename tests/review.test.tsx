// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { ReviewStep } from '../src/ui/ReviewStep';
import { guessMemberMapping, parseMembers } from '../src/lib/members';
import { proposeMatch } from '../src/lib/matching';
import { emptyStore } from '../src/lib/aliasStore';
import type { Decision, NameGroup } from '../src/state';

const grid = [
  ['Codice socio', 'Cognome', 'Nome', 'Anno ultimo rinnovo'],
  ['1001', 'NERI', 'TOMMASO', 2026],
  ['1002', 'PIERI', 'EDOARDO', 2027],
] as any;
const members = parseMembers(grid, guessMemberMapping(grid));
const memberById = new Map(members.map((m) => [m.id, m]));

function group(key: string): NameGroup {
  return { key, variants: [key], sources: ['s1'], count: 3, proposal: proposeMatch(key, members, emptyStore()) };
}

function renderReview(decisions: Record<string, Decision>, assign = vi.fn()) {
  const root = document.createElement('div');
  document.body.appendChild(root);
  act(() => {
    render(
      <ReviewStep
        groups={[group('tom')]}
        members={members}
        memberById={memberById}
        decisions={decisions}
        sources={[]}
        assign={assign}
        confirmMany={vi.fn()}
        reopen={vi.fn()}
        next={vi.fn()}
        goto={vi.fn()}
      />,
      root,
    );
  });
  const row = [...root.querySelectorAll('.nrow')].find((r) => r.querySelector('.raw b')?.textContent === 'tom')!;
  const ignore = [...row.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Ignora');
  return { row, ignore, assign };
}

afterEach(() => { document.body.innerHTML = ''; });

describe('regressione: "Ignora" deve restare disponibile anche con una persona proposta', () => {
  it('nome con abbinamento proposto in automatico', () => {
    expect(group('tom').proposal.status).toBe('probabile');
    const { ignore } = renderReview({});
    expect(ignore).toBeDefined();
  });

  it('nome abbinato per errore e poi riaperto con «cambia»', () => {
    const { ignore, assign } = renderReview({ tom: { memberId: '1001', confirmed: false } });
    expect(ignore).toBeDefined();
    act(() => ignore!.click());
    expect(assign).toHaveBeenCalledWith('tom', null);
  });
});
