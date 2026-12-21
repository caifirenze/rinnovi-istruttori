// @vitest-environment happy-dom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { ResultsStep } from '../src/ui/ResultsStep';
import { guessMemberMapping, parseMembers } from '../src/lib/members';
import { proposeMatch } from '../src/lib/matching';
import { emptyStore } from '../src/lib/aliasStore';
import type { AvailSource, NameGroup, SourcedEntry } from '../src/state';

const grid = [
  ['Codice socio', 'Cognome', 'Nome', 'E-mail', 'Anno ultimo rinnovo'],
  ['1001', 'NERI', 'TOMMASO', 'tommaso.neri@example.org', 2026],
  ['1002', 'PIERI', 'EDOARDO', 'edoardo.pieri@example.org', 2027],
] as any;

afterEach(() => { document.body.innerHTML = ''; });

describe('email degli istruttori', () => {
  it('la colonna email viene riconosciuta', () => {
    const map = guessMemberMapping(grid);
    expect(map.cols.email).toBe(3);
    expect(parseMembers(grid, map)[0].email).toBe('tommaso.neri@example.org');
  });

  it("chi non ha rinnovato compare nei risultati con la sua email", () => {
    const members = parseMembers(grid, guessMemberMapping(grid));
    const memberById = new Map(members.map((m) => [m.id, m]));
    const keys = ['tommaso neri', 'edoardo pieri'];
    const groups: NameGroup[] = keys.map((key) => ({
      key, variants: [key], sources: ['s1'], count: 1, proposal: proposeMatch(key, members, emptyStore()),
    }));
    const entries: SourcedEntry[] = keys.map((key) => ({
      rawName: key, key, date: '2027-01-12', mark: 'si', cellValue: 'x', label: '', sourceId: 's1',
    }));
    const sources = [{ id: 's1', enabled: true, label: 'Corso' }] as AvailSource[];
    const root = document.createElement('div');
    document.body.appendChild(root);
    act(() => {
      render(
        <ResultsStep entries={entries} groups={groups} decisions={{}} memberById={memberById}
          sources={sources} gotoReview={vi.fn()} hasMembers />,
        root,
      );
    });
    const rows = [...root.querySelectorAll('table.results tbody tr')];
    // solo chi deve rinnovare (Neri, rinnovo 2026 per un'uscita del 2027)
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('Tommaso Neri');
    const link = rows[0].querySelector('a[href^="mailto:"]');
    expect(link?.getAttribute('href')).toBe('mailto:tommaso.neri@example.org');
    expect(root.textContent).toContain('Copia email (1)');
  });
});
