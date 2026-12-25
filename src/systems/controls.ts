import { changeSail } from '../logic/sailing';
import { AMMO, nextAmmo } from '../logic/crew';
import type { Game } from '../game';

/** Klavye ve fare girdisini oyun moduna göre yorumlar (menüler, harita, liman, oyun içi tuşlar). */
export class Controls {
  constructor(private readonly g: Game) {}

  handle(): void {
    const g = this.g;
    const inp = g.input;
    if (g.debug && inp.wasPressed('F1')) g.debug.toggle();
    const pl = g.player;

    switch (g.mode) {
      case 'playing':
        if (inp.wasPressed('Escape')) {
          g.pause();
          break;
        }
        if (inp.wasPressed('KeyM')) {
          g.mode = 'map';
          g.bigMap.show(g.mapData(true));
          break;
        }
        if (inp.wasPressed('KeyJ')) {
          g.openJournal();
          break;
        }
        if (inp.wasPressed('KeyW')) pl.kin.sail = changeSail(pl.kin.sail, 1);
        if (inp.wasPressed('KeyS')) pl.kin.sail = changeSail(pl.kin.sail, -1);
        if (inp.wasPressed('KeyR')) {
          g.ps.ammo = nextAmmo(g.ps.ammo);
          const a = AMMO[g.ps.ammo];
          g.notes.push(`${a.name}: ${a.desc}${a.powder > 0 ? ` (barut: ${g.ps.cargo.powder})` : ''}`, 'info');
        }
        if (inp.wasPressed('KeyF')) {
          if (g.port.boardTarget) g.combat.board(g.port.boardTarget);
          else if (g.port.canTakePrize) g.fleet.take();
          else if (g.port.questAction) g.quests.act();
          else if (g.port.raidTarget) g.coast.startRaid(g.port.raidTarget);
          else if (g.port.reopenPort) g.port.open(g.port.reopenPort);
        }
        if (inp.wheel !== 0) g.cam.zoom(inp.wheel, g.settings.cameraSensitivity);
        break;
      case 'dead':
        if (inp.wheel !== 0) g.cam.zoom(inp.wheel, g.settings.cameraSensitivity);
        break;
      case 'paused':
        if (inp.wasPressed('Escape') && !g.menus.escape()) g.resume();
        break;
      case 'map':
        if (inp.wasPressed('Escape') || inp.wasPressed('KeyM')) {
          g.bigMap.hide();
          g.mode = 'playing';
        }
        break;
      case 'journal':
        if (inp.wasPressed('Escape') || inp.wasPressed('KeyJ')) g.closeJournal();
        break;
      case 'port':
        if (inp.wasPressed('Escape')) g.portMenu.close();
        break;
      case 'menu':
        if (inp.wasPressed('Escape')) g.menus.escape();
        break;
    }
  }
}
