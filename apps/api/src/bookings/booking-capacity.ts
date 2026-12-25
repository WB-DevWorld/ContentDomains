import { BadRequestException } from '@nestjs/common';
import type { BookingSettings } from './booking-settings.js';

// How many clients a seller serves at the same time (M-169). Two limits hold at every moment:
// a service takes at most `clients` bookings at once, and all of the seller's bookings together
// need at most `team` people. The default, and the rule on plans below the admin's choice, is
// one of each: one client at a time (M-167).

export const PLAN_ORDER = ['Free', 'Basic', 'Plus', 'Pro', 'Max', 'Ultra'] as const;
export type PlanName = (typeof PLAN_ORDER)[number];

/** team: people serving clients, the seller included. people: how many of them each client needs. */
export type Capacity = { team: number; clients: number; people: number };
export type Held = { offeringId: string; startsAt: number; endsAt: number; people: number };

export const ONE_AT_A_TIME: Capacity = { team: 1, clients: 1, people: 1 };

/** Whether a plan has a feature that starts at `from`. */
export function planHas(plan: string, from: PlanName): boolean {
  const at = PLAN_ORDER.indexOf(plan as PlanName);
  return at >= 0 && at >= PLAN_ORDER.indexOf(from);
}
export const plansFrom = (from: PlanName): PlanName[] => PLAN_ORDER.slice(PLAN_ORDER.indexOf(from));

/** What counts now: the saved numbers on a plan that has them, one client at a time otherwise. */
export function effectiveCapacity(plan: string, saved: Capacity, settings: Pick<BookingSettings, 'capacityFromPlan' | 'maximumTeam'>): Capacity {
  if (!planHas(plan, settings.capacityFromPlan)) return ONE_AT_A_TIME;
  const team = Math.min(saved.team, settings.maximumTeam);
  // A team made smaller than one client needs still serves one client at a time.
  return { team, clients: Math.min(saved.clients, settings.maximumTeam), people: Math.min(saved.people, team) };
}

/** How many more bookings of this service fit at that time: the least at any moment of it. */
export function placesLeft(want: { offeringId: string; startsAt: number; endsAt: number }, capacity: Capacity, held: Held[]): number {
  const during = held.filter((b) => b.startsAt < want.endsAt && b.endsAt > want.startsAt);
  // The fullest moment is always the start of a booking: this one's, or one that starts during it.
  const moments = [want.startsAt, ...during.map((b) => b.startsAt).filter((at) => at > want.startsAt)];
  return Math.max(0, Math.min(...moments.map((at) => {
    const then = during.filter((b) => b.startsAt <= at && b.endsAt > at);
    const people = then.reduce((sum, b) => sum + b.people, 0);
    return Math.min(capacity.clients - then.filter((b) => b.offeringId === want.offeringId).length, Math.floor((capacity.team - people) / capacity.people));
  })));
}

/** The seller's numbers from the service form; null when the form did not send them. */
export function parseCapacity(value: unknown, settings: Pick<BookingSettings, 'maximumTeam'>): Capacity | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'object') throw new BadRequestException('Check how many clients you can take at the same time.');
  const body = value as Record<string, unknown>;
  const whole = (key: string, label: string) => {
    const number = body[key];
    if (typeof number !== 'number' || !Number.isSafeInteger(number) || number < 1 || number > settings.maximumTeam) throw new BadRequestException(`${label} must be a whole number from 1 to ${settings.maximumTeam}.`);
    return number;
  };
  const capacity = { team: whole('teamSize', 'People serving clients'), clients: whole('clientsAtOnce', 'Clients at the same time'), people: whole('peoplePerClient', 'People each client needs') };
  if (capacity.people > capacity.team) throw new BadRequestException('Each client can’t need more people than you have serving clients.');
  return capacity;
}
