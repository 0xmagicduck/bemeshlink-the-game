import type { ServerModule } from '../../core/api.ts';
import { beginners } from './beginner.ts';
import { cells } from './cells.ts';
import { contracts } from './contracts.ts';
import { journal } from './journal.ts';
import { prices } from './prices.ts';
import { economyService } from './service.ts';
import { stalls } from './stall.ts';
import { trades } from './trade.ts';

/** Money is an item, and every exchange is two people at the same place. */
export const module: ServerModule = {
  setup(ctx) {
    const fresh = beginners(ctx);
    economyService(ctx);
    cells(ctx);
    prices(ctx);
    trades(ctx, fresh);
    contracts(ctx, stalls(ctx, fresh, journal(ctx)), fresh);
  },
};
