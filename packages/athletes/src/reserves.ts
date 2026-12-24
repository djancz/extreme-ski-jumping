import { hashString } from '@esj/shared';
import { JUMPER_NATIONS, seededLook } from './kits.ts';
import { ATHLETES_MEN, ATHLETES_WOMEN, seededTraits, type Athlete } from './roster.ts';

/**
 * Team mates for nations whose field is too small for a team event (Phase 19): with
 * them every nation of the jumper editor has four men and four women. All of these
 * people are invented, and they start in team events only.
 *
 * nation: men | women
 */
const RESERVES = `
AUT: | V. Achleitgruber
BUL: P. Dragomanov, S. Veleshki, K. Rusanov | E. Dragomanova, M. Veleshka, I. Rusanova, T. Belkova
CAN: L. Ashcombe, N. Tremblois, J. Harrowgate, E. Pellandon | M. Tremblois, C. Ashcombe
CHN: W. Shenlin, L. Baihe, C. Daoming, G. Ruolan | X. Yunfei, M. Qiaohui
CZE: T. Vranský, P. Jedlan, O. Smrčina | A. Vranská, B. Jedlanová, T. Smrčinová
DEN: M. Skovlund, J. Klitlund, A. Brinkholt, T. Vesterlund | S. Skovlund, I. Klitlund, F. Brinkholt, L. Vesterlund
EST: R. Kivisoo, T. Lepamets | L. Kivisoo, M. Lepamets, K. Raudjalg, E. Tammoja
FIN: V. Koskimaa | E. Koskimaa
FRA: L. Chamvert, T. Roselin, B. Montagnac | C. Chamvert, M. Roselin, A. Montagnac
ISL: H. Fannarsson, B. Eldjárnsson, K. Snævarr, Ó. Hraunfell | S. Eldjárnsdóttir, G. Snævarr, Þ. Hraunfell, E. Fannarsdóttir
ITA: M. Zandobel, L. Valdastri, D. Fiorante, S. Perlosa | G. Zandobel, E. Valdastri, C. Fiorante
KAZ: A. Turemirov, N. Saryozen | A. Turemirova, D. Saryozen, Z. Alatayeva, M. Kökbekova
POL: | Z. Wróblica, H. Jaworowicz, M. Sośnina
ROU: A. Brădeanu, M. Vulturaș, I. Cetinescu, R. Stejaru | D. Brădeanu, E. Vulturaș, S. Cetinescu, L. Stejaru
SUI: | L. Amstalder, N. Gletschmann, R. Oberwalden
SVK: M. Javorovský, P. Smrekár, J. Kriváňan, T. Rosutec | L. Javorovská, Z. Smrekárová, V. Kriváňová
SWE: E. Fjällmark, O. Granlöv, L. Norrskär, A. Björkvall | S. Fjällmark, H. Granlöv, M. Norrskär
TUR: E. Karbeyaz, M. Dağsever, A. Yıldıztepe, K. Çamlıbel | Z. Karbeyaz, D. Dağsever, S. Yıldıztepe, N. Çamlıbel
UKR: V. Smerekan, A. Hutsulenko, D. Polonynko, M. Kremenar | O. Smerekan, Y. Hutsulenko, I. Polonynko, S. Kremenar
USA: | H. Ridgeway, M. Coldbrook, T. Lakemont`;

/** Where a reserve would stand in the field: behind the regulars of small nations. */
const reserveRank = (k: number): number => 38 + 3 * k;

const all: Athlete[] = RESERVES.trim()
  .split('\n')
  .flatMap((line) => {
    const [nation, lists] = line.split(':') as [string, string];
    return lists.split('|').flatMap((list, side) => {
      const women = side === 1;
      const names = list.trim() ? list.split(',').map((n) => n.trim()) : [];
      return names.map((name, k) => {
        const id = `r-${nation.toLowerCase()}-${women ? 'w' : 'm'}${k + 1}`;
        return {
          id,
          name,
          nation,
          women,
          rank: reserveRank(k),
          look: seededLook(nation, hashString(`look:${id}`), women),
          traits: seededTraits(hashString(`traits:${id}`)),
        };
      });
    });
  });

const BY_ID = new Map([...ATHLETES_MEN, ...ATHLETES_WOMEN, ...all].map((a) => [a.id, a]));

/** Anybody who can stand on a hill: the field and the reserves. */
export function anyAthleteById(id: string): Athlete | null {
  return BY_ID.get(id) ?? null;
}

/** Everybody a nation can line up, the strongest first. */
export function squad(nation: string, women: boolean): Athlete[] {
  return [...(women ? ATHLETES_WOMEN : ATHLETES_MEN), ...all]
    .filter((a) => a.nation === nation && a.women === women)
    .sort((a, b) => a.rank - b.rank);
}

/** Nations that can take part in team events: all of them. */
export const TEAM_NATIONS: readonly string[] = JUMPER_NATIONS;
