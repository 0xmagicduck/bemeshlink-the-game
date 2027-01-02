import { CLAN_PERMISSION, type ClanPermission, canGrant, canManage } from '@bml/shared';
import { CLAN_COLORS, MAX_MEMBERS, MAX_ROLES, cleanTag, validName } from '@bml/shared/rules/i-clans/index';
import { useSignal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { Button, Crease, Empty, Field, List } from '../../core/kit.tsx';
import { Pennant, hex } from './pennant.tsx';
import type { Badge, Clans, Role } from './state.ts';

/** A sheet laid over the tabs, and the way back. */
export const Over = ({ c, title, children, to, sign }: { c: Clans; title: string; children: ComponentChildren; to?: () => void; /** Whose sheet it is */ sign?: Badge['clan'] }) => (
  <>
    <div class="clan-over">
      <button type="button" class="clan-back" onClick={() => (to ? to() : (c.page.value = undefined))}>{c.ctx.t('clan.back')}</button>
      <div class="clan-head">
        {sign && <Pennant large tag={sign.tag} color={sign.color} />}
        <h3 class="clan-name">{title}</h3>
      </div>
    </div>
    {children}
  </>
);

/** Ten cloths, chosen by looking. */
const Cloths = ({ c, value, onPick }: { c: Clans; value: number; onPick(color: number): void }) => (
  <fieldset class="clan-cloths">
    <legend>{c.ctx.t('clan.color')}</legend>
    {CLAN_COLORS.map(({ color, name }) => (
      <label key={color} style={{ '--cloth': hex(color) }} title={name[c.ctx.lang.value]}>
        <input type="radio" name="cloth" checked={value === color} aria-label={name[c.ctx.lang.value]} onChange={() => onPick(color)} />
      </label>
    ))}
  </fieldset>
);

/** Without a clan: who asks him, then how to have one's own. */
export function Alone({ c }: { c: Clans }) {
  const { t, send } = c.ctx;
  const invites = c.invites.value;
  const answer = (clan: number, accept: boolean): void => {
    send('clan.answer', { clan, accept });
    c.invites.value = invites.filter((i) => i.clan !== clan);
  };
  return (
    <>
      {invites.map((i) => (
        <section key={i.clan} class="clan-offer">
          <p>{t('clan.invited.by', { by: i.by })}</p>
          <h3 class="clan-name">{i.name}</h3>
          <div class="clan-choice">
            <Button tone="primary" onClick={() => answer(i.clan, true)}>{t('clan.accept')}</Button>
            <Button onClick={() => answer(i.clan, false)}>{t('clan.refuse')}</Button>
          </div>
        </section>
      ))}
      <Empty title={t('clan.none.title')} text={t('clan.none.text')}>
        <Button tone={invites.length ? 'plain' : 'primary'} onClick={() => (c.page.value = { is: 'found' })}>{t('clan.found')}</Button>
      </Empty>
    </>
  );
}

export function Found({ c }: { c: Clans }) {
  const { t, send } = c.ctx;
  const [name, tag, color] = [useSignal(''), useSignal(''), useSignal<number>(CLAN_COLORS[0]!.color)];
  const sign = cleanTag(tag.value);
  return (
    <Over c={c} title={t('clan.found')}>
      <div class="clan-proof">
        <Pennant large tag={sign ?? tag.value.toUpperCase().slice(0, 5)} color={color.value} />
        <b class="clan-name">{name.value.trim() || t('clan.name')}</b>
      </div>
      <form
        class="clan-form"
        onSubmit={(e) => {
          e.preventDefault();
          send('clan.create', { name: name.value.trim(), tag: tag.value.trim(), color: color.value });
        }}
      >
        <Field label={t('clan.name')} hint={t('clan.name.hint')}>
          <input value={name.value} maxLength={24} autoComplete="off" onInput={(e) => (name.value = e.currentTarget.value)} />
        </Field>
        <Field label={t('clan.tag')} hint={t('clan.tag.hint')}>
          <input class="clan-sigle" value={tag.value} maxLength={5} autoComplete="off" autoCapitalize="characters" onInput={(e) => (tag.value = e.currentTarget.value)} />
        </Field>
        <Cloths c={c} value={color.value} onPick={(v) => (color.value = v)} />
        <Button type="submit" tone="primary" disabled={!sign || !validName(name.value.trim())}>{t('clan.found.go')}</Button>
      </form>
    </Over>
  );
}

export function People({ c }: { c: Clans }) {
  const { t } = c.ctx;
  const clan = c.clan.value!;
  const me = c.ctx.state.me.value?.id;
  const roles = new Map(clan.roles.map((r) => [r.id, r]));
  return (
    <>
      <div class="clan-line">
        <p>{t('clan.people.count', { n: clan.members.length, max: MAX_MEMBERS })}</p>
        {c.may('invite') && <Button onClick={() => (c.page.value = { is: 'invite' })}>{t('clan.invite')}</Button>}
      </div>
      <List
        label={t('clan.tab.people')}
        rows={clan.members.map((m) => ({
          id: m.id,
          title: m.id === me ? t('clan.you', { name: m.name }) : m.name,
          end: <span class="clan-rank">{c.roleName(roles.get(m.role))}</span>,
          ...(m.id !== me && { onSelect: () => (c.page.value = { is: 'member', id: m.id }) }),
        }))}
      />
      <Crease>
        <div class="clan-choice">
          <Button tone="quiet" onClick={() => (c.page.value = { is: 'roles' })}>{t('clan.roles')}</Button>
          <Button tone="quiet" onClick={() => (c.page.value = { is: 'flag' })}>{t('clan.settings')}</Button>
        </div>
      </Crease>
    </>
  );
}

export function Invite({ c }: { c: Clans }) {
  const { t, send } = c.ctx;
  const near = c.near().filter((e) => !e.comps.clan);
  const contacts = c.contacts.value;
  const to = useSignal(contacts[0] ?? '');
  return (
    <Over c={c} title={t('clan.invite')}>
      <h3>{t('clan.invite.near')}</h3>
      <List
        label={t('clan.invite.near')}
        empty={<p class="clan-quiet">{t('clan.invite.nobody')}</p>}
        rows={near.map((e) => ({ id: e.id, title: e.comps.name ?? '', end: t('clan.invite'), onSelect: () => send('clan.invite', { who: { t: 'near', player: e.id } }) }))}
      />
      <Crease>
        <h3>{t('clan.invite.radio')}</h3>
        {contacts.length ? (
          <form
            class="clan-form"
            onSubmit={(e) => {
              e.preventDefault();
              send('clan.invite', { who: { t: 'radio', callsign: to.value || contacts[0]! } });
            }}
          >
            <Field label={t('clan.invite.contact')}>
              <select value={to.value || contacts[0]} onChange={(e) => (to.value = e.currentTarget.value)}>
                {contacts.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </Field>
            <Button type="submit" class="clan-transmit">{t('clan.invite.transmit')}</Button>
          </form>
        ) : (
          <p class="clan-quiet">{t('clan.invite.noContact')}</p>
        )}
      </Crease>
    </Over>
  );
}

export function Member({ c, id }: { c: Clans; id: number }) {
  const { t, send, ui } = c.ctx;
  const clan = c.clan.value!;
  const m = clan.members.find((x) => x.id === id);
  const mine = c.mine.value!;
  const role = clan.roles.find((r) => r.id === m?.role);
  const wanted = useSignal<number | undefined>(undefined);
  if (!m || !role) return <Over c={c} title={t('clan.member.gone')}>{null}</Over>;
  const leads = clan.leader === c.ctx.state.me.value?.id;
  const given = clan.roles.filter((r) => canGrant(mine, r));
  const [roles, kick] = [canManage(mine, role, 'roles') && given.length > 0, canManage(mine, role, 'kick')];
  const sure = async (what: 'kick' | 'crown', then: () => void): Promise<void> => {
    if (await ui.confirm({ title: t(`clan.member.${what}.ask`, { who: m.name }), text: t(`clan.member.${what}.text`), confirm: t(`clan.member.${what}`), danger: what === 'kick' })) then();
  };
  return (
    <Over c={c} title={m.name}>
      {roles ? (
        <form
          class="clan-form"
          onSubmit={(e) => {
            e.preventDefault();
            send('clan.role.assign', { player: id, role: wanted.value ?? m.role });
          }}
        >
          <Field label={t('clan.member.role')}>
            <select value={wanted.value ?? m.role} onChange={(e) => (wanted.value = Number(e.currentTarget.value))}>
              {[...new Set([role, ...given])].toSorted((a, b) => a.rank - b.rank).map((r) => <option key={r.id} value={r.id}>{c.roleName(r)}</option>)}
            </select>
          </Field>
          <Button type="submit" disabled={(wanted.value ?? m.role) === m.role}>{t('clan.member.give')}</Button>
        </form>
      ) : (
        <p>{c.roleName(role)}</p>
      )}
      {!roles && !kick && !leads && <p class="clan-quiet">{t('clan.member.above')}</p>}
      <div class="clan-choice">
        {leads && <Button onClick={() => void sure('crown', () => send('clan.leader', { player: id }))}>{t('clan.member.crown')}</Button>}
        {kick && <Button tone="danger" onClick={() => void sure('kick', () => (send('clan.kick', { player: id }), (c.page.value = undefined)))}>{t('clan.member.kick')}</Button>}
      </div>
    </Over>
  );
}

// ---- Roles -----------------------------------------------------------------------------------------------------------
const RIGHTS: [string, ClanPermission[]][] = [
  ['people', ['channelTalk', 'invite', 'kick', 'roles', 'settings', 'channelKey']],
  ['base', ['build', 'demolish', 'chestTake']],
  ['store', ['treasuryDeposit', 'treasuryWithdraw', 'economy']],
  ['out', ['territory', 'diplomacy', 'war']],
];
const count = (permissions: number): number => Object.values(CLAN_PERMISSION).filter((p) => permissions & p).length;

export function Roles({ c }: { c: Clans }) {
  const { t } = c.ctx;
  const clan = c.clan.value!;
  return (
    <Over c={c} title={t('clan.roles')}>
      <List
        label={t('clan.roles')}
        rows={clan.roles.map((r) => ({ id: r.id, title: c.roleName(r), end: <span class="clan-rank">{r.rank ? t('clan.role.rights', { n: count(r.permissions) }) : t('clan.role.all')}</span>, onSelect: () => (c.page.value = { is: 'role', id: r.id }) }))}
      />
      {c.may('roles') && clan.roles.length < MAX_ROLES && <Button onClick={() => (c.page.value = { is: 'role' })}>{t('clan.role.new')}</Button>}
    </Over>
  );
}

export function RoleSheet({ c, id }: { c: Clans; id: number | undefined }) {
  const { t, send } = c.ctx;
  const clan = c.clan.value!;
  const mine = c.mine.value!;
  const role = clan.roles.find((r) => r.id === id);
  const order = clan.roles.filter((r) => r.id !== id && r.rank >= mine.rank);
  const above = role && order.findLast((r) => r.rank <= role.rank);
  const label = useSignal(role ? c.roleName(role) : '');
  const rights = useSignal(role?.permissions ?? CLAN_PERMISSION.channelTalk);
  const under = useSignal((above ?? order.at(-1))?.id);
  const open = role ? role.rank > 0 && canGrant(mine, role) : c.may('roles');
  const leave = (): void => void (c.page.value = { is: 'roles' });
  /** Between the one above and the next: ranks are only an order. */
  const rank = (): number => {
    const from = order.find((r) => r.id === under.value)?.rank ?? 0;
    const next = order.find((r) => r.rank > from)?.rank ?? Math.min(from + 20, 255);
    return Math.max(Math.floor((from + next) / 2), Math.min(from + 1, 255));
  };
  const save = (): void => {
    const same = role && label.value.trim() === c.roleName(role);
    send('clan.role.save', { ...(role && { role: role.id }), name: same ? role.name : label.value.trim(), permissions: rights.value, rank: role && under.value === above?.id ? role.rank : rank() });
    leave();
  };
  const Right = ({ what }: { what: ClanPermission }) => (
    <label class="clan-check">
      <input type="checkbox" checked={(rights.value & CLAN_PERMISSION[what]) !== 0} disabled={!open || !c.may(what)} onChange={() => (rights.value ^= CLAN_PERMISSION[what])} />
      {t(`clan.may.${what}`)}
    </label>
  );
  return (
    <Over c={c} title={role ? c.roleName(role) : t('clan.role.new')} to={leave}>
      <form
        class="clan-form"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        {!open && <p class="clan-quiet">{t('clan.role.locked')}</p>}
        {open && (
          <>
            <Field label={t('clan.role.name')}>
              <input value={label.value} maxLength={24} autoComplete="off" onInput={(e) => (label.value = e.currentTarget.value)} />
            </Field>
            <Field label={t('clan.role.under')}>
              <select value={under.value} onChange={(e) => (under.value = Number(e.currentTarget.value))}>
                {order.map((r: Role) => <option key={r.id} value={r.id}>{c.roleName(r)}</option>)}
              </select>
            </Field>
          </>
        )}
        {RIGHTS.map(([group, all]) => (
          <fieldset key={group} class="clan-rights">
            <legend>{t(`clan.may.${group}`)}</legend>
            {all.map((what) => <Right key={what} what={what} />)}
          </fieldset>
        ))}
        {open && (
          <div class="clan-choice">
            <Button type="submit" tone="primary" disabled={!label.value.trim()}>{t('clan.role.save')}</Button>
            {role && <Button tone="danger" disabled={clan.members.some((m) => m.role === role.id)} onClick={() => (send('clan.role.delete', { role: role.id }), leave())}>{t('clan.role.delete')}</Button>}
          </div>
        )}
      </form>
    </Over>
  );
}

/** What one says of oneself, the key, and the door. */
export function Flag({ c }: { c: Clans }) {
  const { t, send, ui } = c.ctx;
  const clan = c.clan.value!;
  const [motto, color] = [useSignal(clan.motto), useSignal(clan.color)];
  const leads = clan.leader === c.ctx.state.me.value?.id;
  const last = clan.members.length === 1;
  const sure = async (what: 'leave' | 'disband' | 'key', then: () => void): Promise<void> => {
    if (await ui.confirm({ title: t(`clan.${what}.ask`, { clan: clan.name }), text: t(`clan.${what}.text`), confirm: t(what === 'key' ? 'clan.key.rotate' : `clan.${what}`), danger: what !== 'key' })) then();
  };
  return (
    <Over c={c} title={t('clan.settings')}>
      {c.may('settings') && (
        <form
          class="clan-form"
          onSubmit={(e) => {
            e.preventDefault();
            send('clan.settings', { motto: motto.value.trim(), color: color.value });
          }}
        >
          <Field label={t('clan.motto')} hint={t('clan.motto.hint')}>
            <input value={motto.value} maxLength={140} autoComplete="off" onInput={(e) => (motto.value = e.currentTarget.value)} />
          </Field>
          <Cloths c={c} value={color.value} onPick={(v) => (color.value = v)} />
          <Button type="submit" disabled={motto.value.trim() === clan.motto && color.value === clan.color}>{t('clan.role.save')}</Button>
        </form>
      )}
      <Crease>
        <div class="clan-choice">
          {c.may('channelKey') && <Button onClick={() => void sure('key', () => send('clan.key.rotate', {}))}>{t('clan.key.rotate')}</Button>}
          {!leads && <Button tone="danger" onClick={() => void sure('leave', () => send('clan.leave', {}))}>{t('clan.leave')}</Button>}
          {leads && <Button tone="danger" onClick={() => void sure('disband', () => send('clan.disband', {}))}>{t('clan.disband')}</Button>}
        </div>
        {leads && !last && <p class="clan-quiet clan-after">{t('clan.leave.leader')}</p>}
      </Crease>
    </Over>
  );
}
