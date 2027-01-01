import { content } from '@bml/content';
import type { ItemStack } from '@bml/shared';
import { signal } from '@preact/signals';
import { type ComponentChildren, render } from 'preact';
import { addTexts, lang } from '../../core/i18n.ts';
import { Button, Confirm, Crease, Empty, Field, List, Panel, Progress, type Question, Tabs, createSlots } from '../../core/kit.tsx';
import { Sprites } from '../../core/sprites.ts';
import * as coreTexts from '../../core/texts.ts';
import './kit-page.css';

/** Development only (`/kit`): each component with words as long as those of the game. Nothing here is translated. */
const sprites = new Sprites();
const stack = (key: string, qty: number): ItemStack => ({ item: content.items.need(key).id, qty });
const bags = signal<Record<number, (ItemStack | undefined)[]>>({
  1: [stack('wood', 24), stack('stone', 31), stack('biscuit', 3), stack('watch', 1), undefined, undefined, stack('thermometer', 1), undefined, undefined, undefined, undefined, undefined],
  2: [stack('water-flask', 1), stack('vhf-receiver', 1), undefined, undefined, undefined, undefined],
});
const { Slots, held } = createSlots({
  paint: (canvas, s) => sprites.paint(canvas, `items.${content.items.byId(s.item)!.key}`),
  name: (s) => content.items.byId(s.item)!.name[lang.value],
  move(from, to) {
    const next = { ...bags.value, [from.container]: [...bags.value[from.container]!] };
    if (to.container !== from.container) next[to.container] = [...next[to.container]!];
    const [a, b] = [next[from.container]!, next[to.container]!];
    [a[from.slot], b[to.slot]] = [b[to.slot], a[from.slot]];
    bags.value = next;
  },
});
const tab = signal('inventory');
const chosen = signal<string | number>('brume');
const question = signal<Question | undefined>(undefined);
const answer = signal('');

const Specimen = ({ title, children }: { title: string; children: ComponentChildren }) => (
  <div class="specimen">
    <Panel title={title} closeLabel="Fermer" onClose={() => undefined}>
      {children}
    </Panel>
  </div>
);

const Kit = () => (
  <div class="kit">
    <Specimen title="Sac">
      <Tabs
        label="Sac"
        value={tab}
        tabs={[
          {
            id: 'inventory',
            title: 'Rangement',
            content: () => (
              <>
                <Slots container={1} label="Rangement" slots={bags.value[1]!} />
                <h3>À portée de main</h3>
                <Slots container={2} label="À portée de main" slots={bags.value[2]!} />
                <Crease>
                  <p>{held.value ? `${content.items.byId(held.value.stack.item)!.name.fr} : touchez la case où le poser.` : 'Touchez un objet, puis sa destination. Au clavier : flèches, Entrée, Échap.'}</p>
                </Crease>
              </>
            ),
          },
          { id: 'craft', title: 'Fabrication', content: () => <Progress label="Poste à galène" value={7} max={12} reading="encore 40 s" /> },
          { id: 'skills', title: 'Savoir-faire', content: () => <Empty title="Rien d’appris" text="On apprend en faisant : coupez du bois, ramassez des pierres." /> },
        ]}
      />
    </Specimen>
    <Specimen title="Carnet de contacts">
      <List
        label="Contacts"
        rows={[
          { id: 'brume', title: 'Brume 27', detail: '3 relais, arrivé en 14 s', end: '21 h 31' },
          { id: 'genet', title: 'Genêt 4', detail: 'Phonie, signal faible : deux mots perdus', end: '21 h 36' },
          { id: 'veilleur', title: 'Station automatique de la Haute-Fagne', detail: 'Entendue il y a neuf jours, par une nuit d’orage', end: 'hier' },
        ].map((r) => ({ ...r, selected: chosen.value === r.id, onSelect: () => (chosen.value = r.id) }))}
      />
      <Crease>
        <Progress label="Batterie" value={0.64} reading="64 %" />
      </Crease>
      <Progress label="Gourde" value={0.12} reading="presque vide" low />
    </Specimen>
    <Specimen title="Crête du Tambour">
      <Field label="Nom du relais" hint="Il sera visible de ceux qui le reçoivent.">
        <input defaultValue="Crête du Tambour" />
      </Field>
      <Field label="Indicatif" error="Quelqu’un porte déjà cet indicatif. Choisissez-en un autre.">
        <input defaultValue="Brume 27" />
      </Field>
      <Field label="Rôle">
        <select>
          <option>Relais</option>
          <option>Salon</option>
        </select>
      </Field>
      <div class="kit-buttons">
        <Button tone="primary">Enregistrer</Button>
        <Button>Aimanter sur le relief</Button>
        <Button disabled>Il manque un cristal de galène</Button>
        <Button tone="quiet">Annuler</Button>
      </div>
      <Crease>
        <Button tone="danger" onClick={() => (question.value = { title: 'Démonter le relais ?', text: 'Les messages qui passaient par lui devront trouver un autre chemin. Vous récupérez la moitié des pièces.', confirm: 'Démonter', danger: true })}>
          Démonter le relais
        </Button>
      </Crease>
      {answer.value && <p role="status">{answer.value}</p>}
    </Specimen>
    <Specimen title="Radio">
      <Empty title="Personne sur cette fréquence" text="Tournez le cadran, ou montez plus haut : une colline porte plus loin qu’une vallée.">
        <Button>Écouter la bande</Button>
      </Empty>
      <Crease>
        <div class="kit-toasts">
          <p class="toast">Graine ramassée.</p>
          <p class="toast toast-warning">Votre sac est plein. Posez quelque chose avant de ramasser la pierre.</p>
        </div>
      </Crease>
    </Specimen>
    {question.value && (
      <Confirm
        {...question.value}
        answer={(yes) => {
          question.value = undefined;
          answer.value = yes ? 'Relais démonté.' : 'Le relais reste en place.';
        }}
      />
    )}
  </div>
);

export function show(): void {
  addTexts(coreTexts);
  render(<Kit />, document.querySelector('#ui')!);
  // Each panel takes the focus as it opens: here they all do.
  setTimeout(() => {
    if (!document.activeElement?.matches('.sheet')) return;
    (document.activeElement as HTMLElement).blur();
    document.querySelector('.kit')!.scrollTop = 0;
  }, 100);
}
