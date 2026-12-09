import { Controller, Get, UseGuards } from "@nestjs/common";
import { AuthGuard } from "../auth/auth.guard.js";
import { Database } from "../auth/database.js";
import { CurrentUser } from "../auth/identity.js";
import type { Identity } from "../auth/identity.js";

@Controller("leaderboard")
@UseGuards(AuthGuard)
export class LeaderboardController {
  constructor(private readonly database: Database) {}

  @Get()
  async list(@CurrentUser() { user_id }: Identity) {
    const [grouped, users] = await Promise.all([
      this.database.xpEvent.groupBy({
        by: ["user_id"],
        _sum: { delta: true },
      }),
      this.database.user.findMany({
        select: { id: true, display_name: true },
      }),
    ]);

    const xpByUser = new Map<string, number>();
    for (const row of grouped) {
      xpByUser.set(row.user_id, row._sum.delta ?? 0);
    }

    const sorted = users
      .map(user => ({
        user_id: user.id,
        display_name: user.display_name,
        total_xp: xpByUser.get(user.id) ?? 0,
        is_me: user.id === user_id,
      }))
      .sort((a, b) => b.total_xp - a.total_xp || a.user_id.localeCompare(b.user_id));

    const ranked = sorted.map((item, idx) => ({ ...item, rank: idx + 1 }));
    const me = ranked.find(item => item.is_me);

    return {
      entries: ranked.slice(0, 20),
      my_rank: me?.rank ?? null,
      my_total_xp: me?.total_xp ?? 0,
    };
  }
}

