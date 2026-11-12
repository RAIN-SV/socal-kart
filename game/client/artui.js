// Item Kart — the artist's in-race UI (batches 2-4, 11/05), as DOM layers over the game:
//   b2 HUD: speed plate, drift gauge (blue/orange/purple fill clipped to [24, 24+192p], ticks at the real thresholds),
//      timer, lap tag, minimap plate + markers, settings / fullscreen buttons (4 states)
//   b3 race prompts: 3-2-1 + 出发/GO, start lights, banners (good / bad / finish), last lap, wrong way, edge glow
//      (boost = cyan while boosting, hit = one 280 ms coral pulse), pops (coral / cyan / yellow), combo, toast,
//      speech bubble, grid tags, nameplates
//   b4 lobby + results: vehicle cards (normal / selected / occupied + hover / pressed / disabled layers), class and stat
//      icons, stat bars (clipped fill), trait tag, panels, result rows (normal / self / top 3), trophy, score tags,
//      primary button and choice toggles
// Text is never baked: every label is drawn here with the game's font. Files: assets/ui/b2|b3|b4 (manifest.json each).
const U = "../assets/ui";
export const ART = {
  b2: (p) => `${U}/b2/${p}`, b3: (p) => `${U}/b3/${p}`, b4: (p) => `${U}/b4/${p}`,
  thumb: (id) => `${U}/b4/thumbs/${id}.png`,
};
/** kart prop / hero → the artist's uniform vehicle thumbnail (b4/thumbs) */
export const THUMB = { hero: "stereo", hero_stereo: "stereo", k_triple_decker_bus: "bus", k_rhino: "rhino", k_mushroom: "mushroom", k_cauldron: "cauldron", k_magic: "carpet", k_train: "train", k_submarine: "submarine", kart_cloud: "cloud", kart_toast: "toaster", kart_rhino: "rhino", kart_mushroom: "mushroom" };
export const CLASS_ICON = { sport: "sport", truck: "truck", heavy: "heavy", loco: "heavy", light: "light", medium: "medium", offroad: "offroad", bike: "moto" };

export function createArtUi({ root = document.body, lang = "zh" } = {}) {
  const st = document.createElement("style");
  const bg = (url) => `background:url("${url}") center/100% 100% no-repeat`;
  st.textContent = `
  .au-layer{position:fixed;inset:0;pointer-events:none;z-index:38;font-family:inherit}
  .au-count{position:absolute;left:50%;top:50%;width:min(240px,42vw);aspect-ratio:1;transform:translate(-50%,-50%) scale(.4);opacity:0;transition:transform .22s cubic-bezier(.2,1.6,.4,1),opacity .18s}
  .au-count.go{width:min(520px,80vw);aspect-ratio:520/240}
  .au-count.in{transform:translate(-50%,-50%) scale(1);opacity:1}
  .au-lights{position:absolute;left:50%;top:9%;transform:translateX(-50%);display:flex;gap:10px;opacity:0;transition:opacity .2s}
  .au-lights.on{opacity:1}@keyframes auLight{0%{transform:scale(.6);filter:brightness(2)}100%{transform:scale(1);filter:none}}.au-lights i{width:48px;height:48px;display:block;background-size:100% 100%}
  .au-banner{position:absolute;left:50%;top:17%;width:min(560px,88vw);aspect-ratio:5/1;transform:translateX(-50%) scale(.6);opacity:0;transition:transform .25s cubic-bezier(.2,1.5,.4,1),opacity .2s;display:flex;align-items:center;justify-content:center;padding:0 13.7% 0 13.7%;box-sizing:border-box;color:#1F2E3A;font-weight:900;font-size:clamp(18px,4.2vw,34px);text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .au-banner.in{transform:translateX(-50%) scale(1);opacity:1}
  .au-last{position:absolute;left:50%;top:17%;width:min(360px,80vw);aspect-ratio:4/1;transform:translateX(-50%);opacity:0;transition:opacity .25s;${bg(ART.b3("hud/ui_hud_last_lap_normal.svg"))};display:flex;align-items:center;padding-left:23%;box-sizing:border-box;color:#1F2E3A;font-weight:900;font-size:clamp(16px,3.4vw,26px)}
  .au-last.in{opacity:1}.au-last::before{display:none;content:"";position:absolute;left:12%;top:30%;width:9.4%;aspect-ratio:1;${bg(ART.b3("race/ui_race_flag_normal.svg"))}}
  .au-wrong{position:absolute;left:50%;top:31%;width:min(120px,24vw);aspect-ratio:1;transform:translateX(-50%);${bg(ART.b3("hud/ui_hud_wrong_way_normal.svg"))};opacity:0;transition:opacity .2s}
  .au-wrong.in{opacity:1;animation:auPulse .9s ease-in-out infinite}
  @keyframes auPulse{50%{transform:translateX(-50%) scale(1.08)}}
  .au-edge{position:absolute;inset:0;opacity:0;transition:opacity .25s;background-size:100% 100%}
  .au-pop{position:absolute;left:50%;top:58%;width:220px;height:64px;margin-left:-110px;display:flex;align-items:center;justify-content:center;padding:0 22px;box-sizing:border-box;color:#1F2E3A;font-weight:900;white-space:nowrap;animation:auPop .9s ease-out forwards}
  @keyframes auPop{0%{transform:translateY(20px) scale(.5);opacity:0}15%{transform:translateY(0) scale(1.06);opacity:1}25%{transform:scale(1)}75%{opacity:1}100%{transform:translateY(-60px);opacity:0}}
  .au-plate{position:absolute;width:160px;height:36px;margin:-36px 0 0 -80px;display:flex;align-items:center;justify-content:center;padding:0 24px;box-sizing:border-box;font:700 13px system-ui;color:#F4EFDF;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;${bg(ART.b3("hud/ui_hud_nameplate_normal.svg"))}}
  .au-plate.rival{width:auto;min-width:150px;height:40px;margin:-44px 0 0 -90px;padding:0 16px 0 12px;gap:6px;background:linear-gradient(180deg,#ff5a52,#d92b3a);border:2px solid #fff;border-radius:999px;color:#fff;font:900 16px system-ui;box-shadow:0 6px 18px rgba(217,43,58,.55);animation:auRivalPulse .9s ease-in-out infinite;overflow:visible}
  .au-plate.rival::before{content:"⚔";font-size:15px}
  @keyframes auRivalPulse{0%,100%{box-shadow:0 6px 18px rgba(217,43,58,.55),0 0 0 0 rgba(255,90,82,.6)}50%{box-shadow:0 6px 18px rgba(217,43,58,.55),0 0 0 10px rgba(255,90,82,0)}}
  .au-rarrow{position:absolute;left:0;top:0;display:none;align-items:center;gap:8px;pointer-events:none;z-index:7;transform-origin:0 0}
  .au-rarrow .ar{width:0;height:0;border-left:16px solid transparent;border-right:16px solid transparent;border-bottom:26px solid #ff4b4b;filter:drop-shadow(0 3px 6px rgba(0,0,0,.4))}
  .au-rarrow .nm{padding:5px 12px;border-radius:999px;background:linear-gradient(180deg,#ff5a52,#d92b3a);border:2px solid #fff;color:#fff;font:900 14px system-ui;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,.35)}
  .au-plate.me{color:#1F2E3A;${bg(ART.b3("hud/ui_hud_nameplate_self.svg"))}}
  /* b2 HUD */
  .au-speed{position:relative;width:220px;height:80px;margin:0 auto;${bg(ART.b2("hud/ui_hud_speed_normal.svg"))}}
  .au-speed::before{content:"";position:absolute;left:33px;top:28px;width:26px;height:26px;${bg(ART.b2("hud/ui_hud_speed_icon_normal.svg"))}}
  .au-speed b{position:absolute;left:70px;top:16px;width:114px;height:48px;display:flex;align-items:baseline;justify-content:center;gap:4px;font-size:34px;line-height:48px;color:#fff;font-weight:900}
  .au-speed b small{font-size:13px;opacity:.8;font-weight:700}
  .au-drift{position:relative;width:240px;height:18px;margin:4px auto 0;${bg(ART.b2("hud/ui_hud_drift_track_empty.svg"))}}
  .au-drift .f{position:absolute;left:0;top:0;height:18px;width:24px;background-size:240px 18px;background-repeat:no-repeat}
  .au-drift .t{position:absolute;top:0;width:12px;height:18px;margin-left:-6px;${bg(ART.b2("hud/ui_hud_drift_tick_normal.svg"))}}
  .au-timer{position:relative;width:220px;height:64px;${bg(ART.b2("hud/ui_hud_timer_normal.svg"))};margin-left:auto}
  .au-timer::before{content:"";position:absolute;left:32px;top:20px;width:24px;height:24px;${bg(ART.b2("hud/ui_hud_stopwatch_icon_normal.svg"))}}
  .au-timer div{position:absolute;left:67px;width:120px;text-align:left;white-space:nowrap}
  .au-timer .a{top:12px;font-size:20px;font-weight:900;line-height:22px}.au-timer .b{top:35px;font-size:12px;opacity:.85;line-height:16px}
  .au-lap{display:inline-flex;align-items:center;justify-content:center;width:140px;height:36px;${bg(ART.b2("hud/ui_hud_lap_tag_normal.svg"))};font-weight:800;font-size:15px;color:#fff;margin-top:4px}
  .au-btn{border:0 !important;background-color:transparent !important;box-shadow:none !important;background-size:100% 100% !important;background-repeat:no-repeat !important;color:transparent !important;font-size:0 !important}
  .au-btn.set{background-image:url("${ART.b2("system/ui_system_settings_normal.svg")}") !important}
  .au-btn.set:hover{background-image:url("${ART.b2("system/ui_system_settings_hover.svg")}") !important}
  .au-btn.set:active{background-image:url("${ART.b2("system/ui_system_settings_pressed.svg")}") !important}
  .au-btn.fs{background-image:url("${ART.b2("system/ui_system_fullscreen_enter_normal.svg")}") !important}
  .au-btn.fs:hover{background-image:url("${ART.b2("system/ui_system_fullscreen_enter_hover.svg")}") !important}
  .au-btn.fs:active{background-image:url("${ART.b2("system/ui_system_fullscreen_enter_pressed.svg")}") !important}
  .au-btn.fs.x{background-image:url("${ART.b2("system/ui_system_fullscreen_exit_normal.svg")}") !important}
  .au-btn.fs.x:hover{background-image:url("${ART.b2("system/ui_system_fullscreen_exit_hover.svg")}") !important}
  .au-btn.fs.x:active{background-image:url("${ART.b2("system/ui_system_fullscreen_exit_pressed.svg")}") !important}
  /* b3 speech / toast / grid tag */
  .au-speech{background:url("${ART.b3("race/ui_race_speech_normal.svg")}") center/100% 100% no-repeat !important;border:0 !important;box-shadow:none !important;backdrop-filter:none !important;color:#1F2E3A !important;min-width:280px;min-height:60px;box-sizing:border-box;padding:16px 40px 22px !important;display:flex;align-items:center;justify-content:center}
  .pg-ui-toast{background:url("${ART.b3("race/ui_race_toast_normal.svg")}") center/100% 100% no-repeat !important;border:0 !important;box-shadow:none !important;color:#F4EFDF !important;min-width:360px;min-height:44px;box-sizing:border-box;padding:12px 47px !important;text-align:center}
  .au-grid{display:inline-flex;align-items:center;width:180px;height:36px;padding:0 20px 0 25px;box-sizing:border-box;font:700 12px system-ui;color:#F4EFDF;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;${bg(ART.b3("race/ui_race_grid_tag_normal.svg"))}}
  .au-grid.me{color:#1F2E3A;${bg(ART.b3("race/ui_race_grid_tag_self.svg"))}}
  /* b4 lobby cards */
  .au-card{position:relative;width:240px;height:280px;flex:none;box-sizing:border-box;${bg(ART.b4("lobby/ui_lobby_vehicle_card_normal.svg"))};color:#F4EFDF;cursor:pointer;pointer-events:auto}
  .au-card.sel{${bg(ART.b4("lobby/ui_lobby_vehicle_card_selected.svg"))}}
  .au-card.occ{${bg(ART.b4("lobby/ui_lobby_vehicle_card_occupied.svg"))};cursor:not-allowed}
  .au-card::after{content:"";position:absolute;inset:0;background-size:100% 100%}
  .au-card:not(.occ):hover::after{background-image:url("${ART.b4("layers/ui_layers_vehicle_interaction_hover.svg")}")}
  .au-card:not(.occ):active::after{background-image:url("${ART.b4("layers/ui_layers_vehicle_interaction_pressed.svg")}")}
  .au-card.occ::after{background-image:url("${ART.b4("layers/ui_layers_vehicle_interaction_disabled.svg")}")}
  .au-card .img{position:absolute;left:32px;top:36px;width:176px;height:138px;object-fit:contain}
  .au-card .cls{position:absolute;right:20px;top:20px;width:36px;height:36px}
  .au-card .nm{position:absolute;left:38px;top:187px;width:164px;height:23px;font-weight:900;font-size:17px;line-height:23px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .au-card .stt{position:absolute;left:38px;top:214px;width:164px;height:18px;font-size:12px;line-height:18px;opacity:.85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .au-card .bars{position:absolute;left:30px;top:236px;width:180px;display:grid;grid-template-columns:1fr 1fr;gap:2px 8px}
  .au-stat{display:flex;align-items:center;gap:2px}.au-stat img{width:14px;height:14px}
  /* stat bars in the artist palette as CSS (the 220×16 SVG letterboxed in a flexible bar — 11/10) */
  .au-stat .tr{position:relative;flex:1;height:8px;box-sizing:border-box;border-radius:6px;background:#1F2E3A;border:1.5px solid #F4EFDF;overflow:hidden}
  .au-stat .fl{position:absolute;left:0;top:0;bottom:0;border-radius:4px;background:#2FE0E6}
  .au-trait{display:inline-flex;align-items:center;justify-content:center;width:120px;height:28px;white-space:nowrap;overflow:hidden;${bg(ART.b4("lobby/ui_lobby_trait_normal.svg"))};color:#1F2E3A;font:800 12px system-ui}
  .au-choice{min-width:160px;width:auto;height:52px;padding:0 26px !important;white-space:nowrap;border-radius:0 !important;border:0 !important;box-shadow:none !important;backdrop-filter:none !important;${bg(ART.b4("lobby/ui_lobby_choice_idle_normal.svg"))} !important;color:#F4EFDF !important;font-weight:800 !important;cursor:pointer}
  .au-choice:hover{background-image:url("${ART.b4("lobby/ui_lobby_choice_idle_hover.svg")}") !important}
  .au-choice:active{background-image:url("${ART.b4("lobby/ui_lobby_choice_idle_pressed.svg")}") !important}
  .au-choice.sel{background-image:url("${ART.b4("lobby/ui_lobby_choice_selected_normal.svg")}") !important;color:#1F2E3A !important}
  .au-choice:disabled{background-image:url("${ART.b4("lobby/ui_lobby_choice_idle_disabled.svg")}") !important;cursor:default}
  .au-primary{border:0 !important;box-shadow:none !important;background:url("${ART.b4("reused/ui_system_primary_button_normal.svg")}") center/100% 100% no-repeat !important;color:#1F2E3A !important;font-weight:900 !important;min-width:150px;min-height:52px;cursor:pointer}
  .au-primary:hover{background-image:url("${ART.b4("reused/ui_system_primary_button_hover.svg")}") !important}
  .au-primary:active{background-image:url("${ART.b4("reused/ui_system_primary_button_pressed.svg")}") !important}
  .au-primary:disabled{background-image:url("${ART.b4("reused/ui_system_primary_button_disabled.svg")}") !important}
  /* compact kart / driver picker (11/05 layout pass) */
  .k-pick{background:rgba(31,46,58,.86) !important;border:2px solid #F4EFDF !important;border-radius:22px !important;color:#F4EFDF;padding:10px 12px !important;max-width:min(96vw,980px) !important}
  .au-pk-head{display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin:0 2px 8px}.au-pk-head b{font-size:17px}.au-pk-head span{font-size:12px;opacity:.7}
  .au-pk-row{display:flex;gap:8px;overflow-x:auto;padding:2px 2px 6px;scrollbar-width:thin}
  .au-pk-card{flex:none;box-sizing:border-box;border-radius:14px;background:#F4EFDF;border:3px solid #F4EFDF;cursor:pointer;overflow:hidden;transition:transform .12s,border-color .12s}
  .au-pk-card:hover{transform:translateY(-2px)}.au-pk-card.sel{border-color:#2FE0E6;box-shadow:0 0 0 2px #1F2E3A,0 0 14px rgba(47,224,230,.6)}
  .au-pk-card.occ{opacity:.4;cursor:not-allowed}
  .au-pk-card>img,.au-pk-card .em{display:block;width:100%;aspect-ratio:4/3;object-fit:contain;font-size:40px;text-align:center;line-height:2}
  .au-pk-card .nm{display:flex;align-items:center;gap:3px;background:#1F2E3A;color:#F4EFDF;font:800 12px system-ui;padding:4px 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .au-pk-card .nm img{width:16px;height:16px;flex:none}.au-pk-card.sel .nm{background:#2FE0E6;color:#1F2E3A}
  .au-pk-detail{display:flex;gap:12px;align-items:stretch;flex-wrap:wrap;margin-top:6px}
  .au-pk-detail .info{flex:1 1 220px;min-width:200px}.au-pk-detail .sig{font-size:12.5px;line-height:1.4;opacity:.9;margin-bottom:6px}
  .au-pk-detail .bars{display:grid;grid-template-columns:1fr 1fr;gap:5px 12px}.au-pk-detail .au-stat img{width:18px;height:18px}.au-pk-detail .au-stat .tr{height:10px}.au-pk-detail .au-stat .fl{height:10px}
  .au-pk-detail .drv{display:flex;gap:8px;flex:1 1 300px;flex-wrap:wrap}
  .au-pk-drv{flex:1 1 140px;display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:2px 6px;padding:7px 10px;border-radius:12px;background:rgba(244,239,223,.08);border:2px solid transparent;cursor:pointer;min-width:0}
  .au-pk-drv.sel{border-color:#FFD23F;background:rgba(255,210,63,.14)}.au-pk-drv.occ{opacity:.45;cursor:default}
  .au-pk-drv .dot{width:10px;height:10px;border-radius:50%}.au-pk-drv b{font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .au-pk-drv .au-trait{width:auto;min-width:52px;height:22px;padding:0 8px;font-size:11px}
  .au-pk-drv i{grid-column:1/-1;font-style:normal;font-size:11px;opacity:.75;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .au-pk-cup{font-size:11px;opacity:.6;margin-top:7px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  /* results / standings (11/05 redesign, game-ui rules: one focal point — the winner; every element earns its space;
     rows read in one glance: rank · colour · name · points; motion only to guide the eye — podium rises, rows stagger) */
  #pg-ui .pg-ui-results{background:rgba(10,18,26,.55) !important;align-items:flex-start !important;padding-top:max(56px,6vh);box-sizing:border-box}
  #pg-ui .pg-ui-results .card{${nineI(ART.b4("common/ui_common_panel_main_normal.svg"), 42, 48, 42, 48, 0.7)};border-radius:0 !important;box-shadow:none !important;padding:0 14px 6px !important;min-width:min(420px,92vw) !important;max-width:min(600px,94vw) !important;max-height:calc(100vh - 160px);overflow:auto;color:#F4EFDF}
  #pg-ui .pg-ui-results h1{color:#FFD23F !important;font-size:clamp(22px,4vw,30px) !important;display:flex;align-items:center;justify-content:center;gap:8px}
  #pg-ui .pg-ui-results h1::before{content:"";flex:none;display:inline-block;width:44px;height:44px;background:url("${ART.b4("results/ui_results_trophy_normal.svg")}") center/100% 100% no-repeat}
  #pg-ui .pg-ui-results .subtitle{font-size:13px !important;letter-spacing:.08em;opacity:.7}
  #pg-ui .pg-ui-podium{height:auto !important;margin:10px 0 8px !important;gap:8px !important}
  #pg-ui .pg-ui-podium .p{width:clamp(96px,22vw,128px) !important}
  #pg-ui .pg-ui-podium .p .name{color:#F4EFDF !important;font-size:14px !important;max-width:100% !important}
  #pg-ui .pg-ui-podium .p .val{display:inline-flex;align-items:center;justify-content:center;min-width:64px;height:24px;margin-top:3px;color:#1F2E3A;font:800 12px system-ui;opacity:1 !important;${nineI(ART.b4("results/ui_results_score_tag_gain.svg"), 10, 16, 10, 16, 0.9)};border-width:0 10px !important}
  #pg-ui .pg-ui-podium .p .blk{position:relative;border:0 !important;border-radius:14px 14px 0 0 !important;color:transparent !important;animation:none !important;padding:0 !important}
  #pg-ui .pg-ui-podium .p.r1 .blk{height:84px !important;background:#FFD23F !important}#pg-ui .pg-ui-podium .p.r2 .blk{height:60px !important;background:#C9D3DA !important}#pg-ui .pg-ui-podium .p.r3 .blk{height:44px !important;background:#E39A5B !important}
  #pg-ui .pg-ui-podium .p .blk::after{content:"";position:absolute;left:50%;top:6px;width:40px;height:40px;margin-left:-20px;background-size:100% 100%}
  #pg-ui .pg-ui-podium .p.r3 .blk::after{width:32px;height:32px;margin-left:-16px;top:5px}
  #pg-ui .pg-ui-podium .p.r1 .blk::after{background-image:url("${ART.b4("reused/ui_hud_rank_badge_gold.svg")}")}
  #pg-ui .pg-ui-podium .p.r2 .blk::after{background-image:url("${ART.b4("reused/ui_hud_rank_badge_silver.svg")}")}
  #pg-ui .pg-ui-podium .p.r3 .blk::after{background-image:url("${ART.b4("reused/ui_hud_rank_badge_bronze.svg")}")}
  #pg-ui .pg-ui-results .pg-ui-rows{display:flex;flex-direction:column;gap:6px}
  #pg-ui .pg-ui-results .pg-ui-rows .row{${nineI(ART.b4("results/ui_results_row_normal.svg"), 22, 76, 22, 76, 0.5)};border-width:0 38px !important;min-height:42px !important;padding:0 4px !important;margin:0 -26px;gap:10px !important;font-size:14px !important;color:#F4EFDF !important}
  #pg-ui .pg-ui-results .pg-ui-rows .row.hl{border-image-source:url("${ART.b4("results/ui_results_row_self.svg")}") !important;color:#1F2E3A !important;font-weight:800}
  #pg-ui .pg-ui-results .pg-ui-rows .row.w{border-image-source:url("${ART.b4("results/ui_results_row_top3.svg")}") !important;color:#1F2E3A !important}
  #pg-ui .pg-ui-results .pg-ui-rows .row .rank{width:22px;text-align:center;font-weight:900;opacity:.8}
  #pg-ui .pg-ui-results .pg-ui-rows .row .pg-ui-sq{width:10px;height:10px;border-radius:50%}
  #pg-ui .pg-ui-results .pg-ui-rows .row .nm{flex:1;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #pg-ui .pg-ui-results .pg-ui-rows .row .vl{font-weight:900;font-variant-numeric:tabular-nums}
  #pg-ui .pg-ui-results .pg-ui-rows .row .sb{font-size:12px;opacity:.85;white-space:nowrap}
  #pg-ui .pg-ui-results .note{font-size:13px !important;opacity:.65 !important;margin:8px 0 2px !important}
  @media (prefers-reduced-motion:reduce){#pg-ui .pg-ui-podium .p,#pg-ui .pg-ui-rows .row{animation:none !important}}
  .au-score{display:inline-flex;align-items:center;justify-content:center;width:72px;height:24px;${bg(ART.b4("results/ui_results_score_tag_gain.svg"))};color:#1F2E3A;font:800 12px system-ui}
  .au-score.n{${bg(ART.b4("results/ui_results_score_tag_neutral.svg"))}}
  .au-panel{background:url("${ART.b4("common/ui_common_panel_main_normal.svg")}") center/100% 100% no-repeat !important;border:0 !important;box-shadow:none !important;backdrop-filter:none !important}
  .au-key{display:inline-flex;align-items:center;justify-content:center;min-width:28px;height:28px;padding:0 6px;box-sizing:border-box;${bg(ART.b4("common/ui_common_keycap_normal.svg"))};color:#1F2E3A;font:800 12px system-ui}
  .au-combo{position:absolute;right:18%;top:26%;width:96px;height:96px;display:flex;flex-direction:column;align-items:center;justify-content:center;${bg(ART.b3("race/ui_race_combo_normal.svg"))};color:#1F2E3A;font-weight:900;animation:auPop 1.1s ease-out forwards}
  .au-combo b{font-size:28px;line-height:1}.au-combo small{font-size:10px;margin-top:2px}
  .au-choice.sel:hover{background-image:url("${ART.b4("lobby/ui_lobby_choice_selected_hover.svg")}") !important}
  .au-choice.sel:active{background-image:url("${ART.b4("lobby/ui_lobby_choice_selected_pressed.svg")}") !important}
  .au-choice.sel:disabled{background-image:url("${ART.b4("lobby/ui_lobby_choice_selected_disabled.svg")}") !important}
  .au-card:not(.occ):not(:hover)::after{background-image:url("${ART.b4("layers/ui_layers_vehicle_interaction_normal.svg")}")}
  /* keycaps as CSS in the artist palette (11/10: the sliced SVG left a detached "underline" and the arrow icons lost to
     a more specific rule) */
  kbd,#pg-hud .pg-card kbd{display:inline-flex !important;align-items:center;justify-content:center;vertical-align:middle;box-sizing:border-box;height:28px;min-width:28px;margin:0 2px;padding:0 7px !important;border:1.5px solid #182D3A !important;border-radius:9px !important;border-image:none !important;background:#F4EFDF !important;box-shadow:0 2px 0 rgba(24,45,58,.35) !important;color:#1F2E3A !important;font:800 12px system-ui !important;text-shadow:none !important}
  kbd.au-arr,#pg-hud .pg-card kbd.au-arr{width:28px;padding:0 !important;font-size:0 !important;background:#F4EFDF center/22px 22px no-repeat !important}
  kbd.au-arr.up,#pg-hud .pg-card kbd.au-arr.up{background-image:url("${ART.b4("common/ui_common_key_arrow_up.svg")}") !important}
  kbd.au-arr.down,#pg-hud .pg-card kbd.au-arr.down{background-image:url("${ART.b4("common/ui_common_key_arrow_down.svg")}") !important}
  kbd.au-arr.left,#pg-hud .pg-card kbd.au-arr.left{background-image:url("${ART.b4("common/ui_common_key_arrow_left.svg")}") !important}
  kbd.au-arr.right,#pg-hud .pg-card kbd.au-arr.right{background-image:url("${ART.b4("common/ui_common_key_arrow_right.svg")}") !important}
  /* one UI font everywhere (a few panels fell back to a serif face) */
  body,.k-pick,.au-layer,.au-sys,#pg-hud,#pg-ui,button,select{font-family:system-ui,-apple-system,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif}
  /* help card: a short, scannable grid */
  .au-help{display:grid;grid-template-columns:auto 1fr;gap:9px 14px;align-items:center;margin:10px 0 4px;font-size:14px;line-height:1.5;text-align:left}
  .au-help dt{font-weight:900;color:#1F2E3A;white-space:nowrap}.au-help dd{margin:0;color:#2c3e4c}
  .au-help .c{display:inline-block;width:12px;height:12px;border-radius:50%;vertical-align:middle;margin:0 1px}
  #pg-hud #pg-overlay .pg-card{${nineI(ART.b4("common/ui_common_panel_light_normal.svg"), 42, 48, 42, 48, 0.75)};border-radius:0 !important;color:#1F2E3A !important;box-shadow:none !important;backdrop-filter:none !important;padding:4px 10px !important;text-shadow:none !important;max-width:min(560px,88vw) !important;max-height:82vh;overflow:auto;box-sizing:border-box}
  #pg-hud #pg-overlay .pg-card h1{color:#1F2E3A;font-size:22px}#pg-hud #pg-overlay .pg-card h2{color:#1F2E3A;opacity:.7}
  #pg-hud #pg-overlay .pg-card p{margin:6px 0;line-height:1.75}
  #pg-hud #pg-overlay .pg-card kbd{border:0;border-radius:0;padding:0 7px;font-size:12px;margin:0 1px}
  #pg-hud #pg-overlay .pg-card button{border:0 !important;box-shadow:none !important;outline:0;padding:0 28px !important;border-radius:0 !important;color:#1F2E3A !important;font-weight:900;min-width:150px;min-height:52px;background-color:transparent !important;background:url("${ART.b4("reused/ui_system_primary_button_normal.svg")}") center/100% 100% no-repeat}
  #pg-hud #pg-overlay .pg-card button:hover{background-image:url("${ART.b4("reused/ui_system_primary_button_hover.svg")}")}
  /* variable-width pieces as nine-slice (an SVG background keeps its aspect ratio and would not stretch) */
  .au-choice{${nineI(ART.b4("lobby/ui_lobby_choice_idle_normal.svg"), 25, 34, 25, 34, 0.8)};border-width:0 20px !important;height:44px !important;min-width:120px !important;padding:0 6px !important}
  .au-choice:hover{border-image-source:url("${ART.b4("lobby/ui_lobby_choice_idle_hover.svg")}") !important}
  .au-choice:active{border-image-source:url("${ART.b4("lobby/ui_lobby_choice_idle_pressed.svg")}") !important}
  .au-choice:disabled{border-image-source:url("${ART.b4("lobby/ui_lobby_choice_idle_disabled.svg")}") !important}
  .au-choice.sel{border-image-source:url("${ART.b4("lobby/ui_lobby_choice_selected_normal.svg")}") !important}
  .au-choice.sel:hover{border-image-source:url("${ART.b4("lobby/ui_lobby_choice_selected_hover.svg")}") !important}
  .au-choice.sel:active{border-image-source:url("${ART.b4("lobby/ui_lobby_choice_selected_pressed.svg")}") !important}
  .au-choice.sel:disabled{border-image-source:url("${ART.b4("lobby/ui_lobby_choice_selected_disabled.svg")}") !important}
  .au-primary,#pg-hud #pg-overlay .pg-card button{${nineI(ART.b4("reused/ui_system_primary_button_normal.svg"), 26, 40, 26, 40, 0.8)};border-width:0 24px !important;min-height:50px;padding:0 8px !important}
  .au-primary:hover,#pg-hud #pg-overlay .pg-card button:hover{border-image-source:url("${ART.b4("reused/ui_system_primary_button_hover.svg")}") !important}
  .au-primary:active,#pg-hud #pg-overlay .pg-card button:active{border-image-source:url("${ART.b4("reused/ui_system_primary_button_pressed.svg")}") !important}
  .au-primary:disabled{border-image-source:url("${ART.b4("reused/ui_system_primary_button_disabled.svg")}") !important}
  .au-trait{${nineI(ART.b4("lobby/ui_lobby_trait_normal.svg"), 13, 26, 13, 26, 0.85)};border-width:0 12px !important;box-sizing:border-box;width:auto !important;min-width:56px;padding:0 2px !important;height:24px !important}
  .pg-ui-toast{${nineI(ART.b3("race/ui_race_toast_normal.svg"), 21, 46, 21, 46, 1)};border-width:0 30px !important;min-width:0 !important;min-height:44px;padding:12px 8px !important}
  .au-speech{${nineI(ART.b3("race/ui_race_speech_normal.svg"), 24, 40, 24, 40, 1)};border-width:0 26px !important;min-width:0 !important;padding:16px 8px 22px !important}
  @media (max-width:600px){.au-speed,.au-drift{transform:scale(.8)}.au-timer{transform:scale(.8);transform-origin:100% 0}.pg-ui-toast{min-width:0}}
  @media (prefers-reduced-motion:reduce){.au-count,.au-banner,.au-pop,.au-wrong.in{animation:none !important;transition:opacity .2s !important}}
  `;
  document.head.appendChild(st);
  const L = document.createElement("div"); L.className = "au-layer"; root.appendChild(L);
  const el = (cls, parent = L) => { const d = document.createElement("div"); d.className = cls; parent.appendChild(d); return d; };
  // edge glows must fill ANY aspect: an SVG keeps its own 16:9 (preserveAspectRatio meet) even at background-size 100% 100%,
  // which left clear bands at the sides on wide / tall windows (11/10) — load it with preserveAspectRatio="none"
  const stretchSvg = (el2, u) => fetch(u).then((r) => r.text()).then((t) => { const svg = t.replace(/<svg\b(?![^>]*preserveAspectRatio)/, '<svg preserveAspectRatio="none"'); el2.style.backgroundImage = `url("${URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }))}")`; }).catch(() => { el2.style.backgroundImage = `url("${u}")`; });
  const edgeB = el("au-edge"); stretchSvg(edgeB, ART.b3("feedback/ui_feedback_edge_boost.svg"));
  const edgeH = el("au-edge"); stretchSvg(edgeH, ART.b3("feedback/ui_feedback_edge_hit.svg"));
  const count = el("au-count"), lights = el("au-lights"), banner = el("au-banner"), last = el("au-last"), wrong = el("au-wrong");
  lights.innerHTML = "<i></i><i></i><i></i>";
  const plates = el("au-layer", root); plates.style.zIndex = "6";   // below the HUD, the pickers and the help card
  const LIGHT = { off: ART.b3("race/ui_race_start_light_off.svg"), red: ART.b3("race/ui_race_start_light_red.svg"), green: ART.b3("race/ui_race_start_light_green.svg") };
  const setLights = (n) => { [...lights.children].forEach((i, k) => { i.style.backgroundImage = `url("${n === "go" ? LIGHT.green : k < 3 - n + 1 && n > 0 ? LIGHT.red : LIGHT.off}")`; }); };
  let countT = 0, bannerT = 0, lastT = 0, lightsT = 0;
  const api = {
    /** server countdown step n (3, 2, 1) or "go" */
    count(n, o = {}) {
      const go = n === "go";
      if (o.lightsOnly) {   // 11/10 d: the start lights alone (no 3-2-1 numbers): each new red light pops in, all green at GO
        setLights(go ? "go" : n); lights.classList.add("on"); const lit = go ? [...lights.children] : [lights.children[3 - n]].filter(Boolean);
        for (const i of lit) { i.style.animation = "none"; void i.offsetWidth; i.style.animation = "auLight .32s cubic-bezier(.2,1.6,.4,1)"; }
        clearTimeout(lightsT); lightsT = setTimeout(() => lights.classList.remove("on"), go ? 1200 : 3000); return;
      }
      count.className = "au-count" + (go ? " go" : ""); count.style.background = `url("${go ? ART.b3(`race/ui_race_start_${lang === "zh" ? "zh" : "en"}.svg`) : ART.b3(`race/ui_race_countdown_${Math.max(1, Math.min(3, n))}.svg`)}") center/contain no-repeat`;
      void count.offsetWidth; count.classList.add("in"); clearTimeout(countT); countT = setTimeout(() => count.classList.remove("in"), go ? 900 : 800);
      setLights(go ? "go" : n); lights.classList.add("on"); clearTimeout(lightsT); lightsT = setTimeout(() => lights.classList.remove("on"), go ? 1200 : 3000);
    },
    /** one banner at a time: kind good | bad | finish */
    banner(kind, text, ms = 1800) {
      last.classList.remove("in");
      banner.style.background = `url("${ART.b3(`race/ui_race_banner_${kind}.svg`)}") center/100% 100% no-repeat`; banner.textContent = text;
      banner.classList.remove("in"); void banner.offsetWidth; banner.classList.add("in"); clearTimeout(bannerT); bannerT = setTimeout(() => banner.classList.remove("in"), ms);
    },
    lastLap(text) { banner.classList.remove("in"); last.textContent = text; last.classList.add("in"); clearTimeout(lastT); lastT = setTimeout(() => last.classList.remove("in"), 2200); },
    wrongWay(on) { wrong.classList.toggle("in", !!on); },
    /** boost: on while boosting; hit: one weak 280 ms pulse */
    edge(kind, on = true) {
      if (kind === "boost") { edgeB.style.opacity = on ? "0.85" : "0"; return; }
      edgeH.style.transition = "none"; edgeH.style.opacity = "0.75"; void edgeH.offsetWidth; edgeH.style.transition = "opacity .28s ease-out"; setTimeout(() => { edgeH.style.opacity = "0"; }, 30);
    },
    /** a pop label: kind coral (bad) | cyan (boost / good) | yellow (perfect); size = font px */
    pop(text, kind = "cyan", size = 24) {
      const d = el("au-pop"); d.style.background = `url("${ART.b3(`race/ui_race_pop_${kind}.svg`)}") center/100% 100% no-repeat`;
      d.style.fontSize = Math.max(14, Math.min(26, size * 0.8)) + "px"; d.textContent = text;
      for (const o of L.querySelectorAll(".au-pop")) if (o !== d) o.remove();   // one pop at a time — a new one replaces, never stacks
      setTimeout(() => d.remove(), 950);
    },
    /** nameplates: list of { key, name, self, x, y } in screen px (null = hidden) */
    plates(list) {
      const seen = new Set();
      for (const p of list) {
        let d = plates.querySelector(`[data-k="${p.key}"]`);
        if (!d) { d = el("au-plate", plates); d.dataset.k = p.key; }
        seen.add(d); d.className = "au-plate" + (p.self ? " me" : p.rival ? " rival" : ""); if (d.textContent !== p.name) d.textContent = p.name;
        d.style.transform = `translate(${p.x.toFixed(0)}px,${p.y.toFixed(0)}px) scale(${p.s.toFixed(2)})`; d.style.left = "0"; d.style.top = "0";
      }
      for (const d of [...plates.children]) if (!seen.has(d)) d.remove();
    },
    /** 11/10 g: the rival (宿敌) off screen / behind you: a red arrow at the screen edge pointing at it + its name.
     *  o = { x, y, ang (radians, 0 = up), name } or null to hide. */
    rivalArrow(o) {
      let d = plates.querySelector(".au-rarrow");
      if (!d) { d = el("au-rarrow", plates); d.innerHTML = '<div class="ar"></div><div class="nm"></div>'; }
      if (!o) { d.style.display = "none"; return; }
      d.style.display = "flex"; const nm = d.querySelector(".nm"); if (nm.textContent !== o.name) nm.textContent = o.name;
      d.querySelector(".ar").style.transform = `rotate(${o.ang.toFixed(3)}rad)`;
      d.style.transform = `translate(${o.x.toFixed(0)}px,${o.y.toFixed(0)}px) translate(-50%,-50%)`;
    },
    /** combo badge (b3): ×n perfect moves in a row */
    combo(n, label = "COMBO") { L.querySelector(".au-combo")?.remove(); const d = el("au-combo"); d.innerHTML = `<b>×${n}</b><small>${label}</small>`; setTimeout(() => d.remove(), 1150); },
    hideAll() { for (const e of [count, banner, last]) e.classList.remove("in"); lights.classList.remove("on"); wrong.classList.remove("in"); edgeB.style.opacity = "0"; },
  };
  // keycaps: every <kbd> gets the artist keycap; arrow keys (↑ ↓ ← →) get the arrow keycaps
  const ARR = { "↑": "up", "↓": "down", "←": "left", "→": "right" };
  const kbds = () => { for (const k of document.querySelectorAll("kbd:not([data-au])")) { k.dataset.au = "1"; const a = ARR[k.textContent.trim()]; if (a) { k.classList.add("au-arr", a); k.title = k.textContent; } } };
  new MutationObserver(kbds).observe(document.body, { childList: true, subtree: true }); kbds();
  return api;
}
/** the HTML of a speed plate + drift gauge (the game keeps the elements and updates them) */
export function dashHtml(ticks) {
  return `<div class="au-speed"><b data-r="spd"></b></div><div data-r="tag" class="k-title" style="font-size:14px;height:18px;margin-top:2px"></div>` +
    `<div class="au-drift" data-r="bar"><div class="f"></div>${ticks.map((t) => `<div class="t" style="left:${(24 + 192 * t).toFixed(1)}px"></div>`).join("")}</div>`;
}
/** drift gauge fill: p 0..1, tier 0-3 (blue / orange / purple) — clipped, never a stretched image */
export function setDrift(bar, p, tier) {
  const f = bar.firstElementChild, c = tier >= 3 ? "purple" : tier === 2 ? "orange" : "blue";
  f.style.width = (24 + 192 * Math.max(0, Math.min(1, p))).toFixed(1) + "px";
  const url = ART.b2(`hud/ui_hud_drift_fill_${c}.svg`); if (f.dataset.c !== c) { f.dataset.c = c; f.style.backgroundImage = `url("${url}")`; }
}
export function statBar(icon, v, max = 5) {
  const p = Math.max(0, Math.min(1, v / max));
  return `<div class="au-stat"><img src="${ART.b4(`lobby/ui_lobby_stat_icon_${icon}.svg`)}"><div class="tr"><div class="fl" style="width:${(100 * p).toFixed(0)}%"></div></div></div>`;
}

// ---- batch 5 (11/05): settings controls, touch controls, system states (loading / connection / recovery) ----
ART.b5 = (p) => `${U}/b5/${p}`;
const B5 = ART.b5;
/** nine-slice: slice insets (1x px of the artist file) drawn at k × their size */
const nine = (url, t, r, b, l, k = 1) => `border-style:solid;border-width:${t * k}px ${r * k}px ${b * k}px ${l * k}px;border-image:url("${url}") ${t} ${r} ${b} ${l} fill / ${t * k}px ${r * k}px ${b * k}px ${l * k}px stretch;background:none`;
const nineI = (...a) => nine(...a).split(";").map((d) => d + " !important").join(";");
let b5css = false;
/** batch-5 skins: settings panel / switches / dropdowns / close, touch buttons (touch.js stays untouched: CSS only), recovery background */
export function installB5() {
  if (b5css) return; b5css = true;
  const st = document.createElement("style");
  st.textContent = `
  .au-set{${nineI(B5("settings/ui_settings_panel_normal.svg"), 70, 70, 70, 70, 0.4)};box-shadow:none !important;backdrop-filter:none !important;color:#F4EFDF !important;padding:6px 10px !important;min-width:320px !important}
  .au-set .in{min-width:280px}
  .au-set .row{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:8px 0;font-size:14px;font-weight:700}
  .au-sw{width:68px;height:36px;flex:none;border:0;padding:0;cursor:pointer;background:url("${B5("settings/ui_settings_switch_off.svg")}") center/100% 100% no-repeat}
  .au-sw.on{background-image:url("${B5("settings/ui_settings_switch_on.svg")}")}
  .au-sw:disabled{cursor:default;background-image:url("${B5("settings/ui_settings_switch_disabled_off.svg")}")}
  .au-sw.on:disabled{background-image:url("${B5("settings/ui_settings_switch_disabled_on.svg")}")}
  .au-sw:focus-visible,.au-dd:focus-visible,.au-x:focus-visible{outline:3px solid #FFD23F;outline-offset:2px}
  .au-dd{appearance:none;-webkit-appearance:none;width:170px;height:40px;flex:none;box-sizing:border-box;cursor:pointer;color:#F4EFDF;font:700 13px system-ui;padding:0 2px;${nine(B5("settings/ui_settings_dropdown_normal.svg"), 24, 52, 24, 38, 0.77)};border-width:2px 36px 2px 22px;line-height:36px}
  .au-dd:focus,.au-dd:active{border-image-source:url("${B5("settings/ui_settings_dropdown_open.svg")}")}
  .au-dd:disabled{border-image-source:url("${B5("settings/ui_settings_dropdown_disabled.svg")}")}
  .au-dd option{color:#1F2E3A}
  .au-x{width:40px;height:40px;border:0;padding:0;cursor:pointer;font-size:0;background:url("${B5("settings/ui_settings_close_normal.svg")}") center/100% 100% no-repeat}
  .au-x:active{background-image:url("${B5("settings/ui_settings_close_pressed.svg")}")}
  #pg-touch .tb{background:url("${B5("touch/ui_touch_left_normal.svg")}") center/100% 100% no-repeat !important;border:0 !important;box-shadow:none !important;color:#F4EFDF !important}
  #pg-touch .left{font-size:0 !important}#pg-touch .right{font-size:0 !important;background-image:url("${B5("touch/ui_touch_right_normal.svg")}") !important}
  #pg-touch .left.on{background-image:url("${B5("touch/ui_touch_left_pressed.svg")}") !important}#pg-touch .right.on{background-image:url("${B5("touch/ui_touch_right_pressed.svg")}") !important}
  #pg-touch .drift{background-image:url("${B5("touch/ui_touch_drift_normal.svg")}") !important}#pg-touch .drift.on{background-image:url("${B5("touch/ui_touch_drift_pressed.svg")}") !important;color:#1F2E3A !important}
  #pg-touch .item{background-image:url("${B5("touch/ui_touch_item_normal.svg")}") !important}#pg-touch .item.on{background-image:url("${B5("touch/ui_touch_item_pressed.svg")}") !important}
  #pg-touch .brake{background-image:url("${B5("touch/ui_touch_left_normal.svg")}") !important;font-size:16px !important}#pg-touch .brake.on{background-image:url("${B5("touch/ui_touch_left_pressed.svg")}") !important}
  #pg-touch .au-reset{right:calc(env(safe-area-inset-right,0px) + 70px);top:calc(env(safe-area-inset-top,0px) + 100px);width:56px;height:56px;font-size:0 !important;background-image:url("${B5("touch/ui_touch_reset_normal.svg")}") !important}
  #pg-touch .au-reset.on{background-image:url("${B5("touch/ui_touch_reset_pressed.svg")}") !important}
  #pg-touch .stick{width:144px !important;height:144px !important;border:0 !important;background:url("${B5("touch/ui_touch_joystick_base_normal.svg")}") center/100% 100% no-repeat !important}
  #pg-touch .knob{background:url("${B5("touch/ui_touch_joystick_thumb_normal.svg")}") center/100% 100% no-repeat !important}
  #pg-touch .stick:active .knob{background-image:url("${B5("touch/ui_touch_joystick_thumb_pressed.svg")}") !important}
  :root{--pg-recovery-bg:url("${B5("system/ui_system_recovery_background_normal.svg")}") center/cover no-repeat}
  .au-sys{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;pointer-events:auto;font-family:system-ui,sans-serif}
  .au-sys.bg{background:var(--pg-recovery-bg)}
  .au-sys .p{width:min(420px,88vw);min-height:220px;box-sizing:border-box;${nine(B5("system/ui_system_reconnect_panel_normal.svg"), 62, 70, 62, 70, 0.45)};padding:14px 18px;color:#F4EFDF;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center}
  .au-sys .p>div{display:flex;flex-direction:column;align-items:center;gap:10px}
  .au-sys .ic{width:56px;height:56px}.au-sys .ic.pulse{animation:auSlow 1.6s ease-in-out infinite}
  @keyframes auSlow{50%{opacity:.45}}
  .au-sys .t{font-weight:800;font-size:17px}.au-sys .s{font-size:13px;opacity:.85}
  .au-load{position:relative;width:280px;height:24px;margin:6px auto 0;background:url("${B5("system/ui_system_loading_track_normal.svg")}") center/100% 100% no-repeat}
  .au-load i{position:absolute;inset:0;background:url("${B5("system/ui_system_loading_fill_normal.svg")}") 0 0/280px 24px no-repeat;width:28px}
  .au-sys .ill{width:128px;height:112px}
  @media (prefers-reduced-motion:reduce){.au-sys .ic.pulse{animation:none}}
  `;
  document.head.appendChild(st);
  const pre = new Image(); pre.src = B5("system/ui_system_recovery_background_normal.svg");   // preloaded: shown when the GL canvas is gone
}
/** loading / connection overlay. state: "loading" (p = 0..1 or null = unknown) | "reconnecting" | "failed" | "restored" | null */
export function systemUi(lang = "zh") {
  installB5();
  const zh = lang === "zh", T = (a, b) => (zh ? a : b);
  let d = null, hideT = 0;
  const show = (html, bg) => { clearTimeout(hideT); if (!d) { d = document.createElement("div"); document.body.appendChild(d); } d.className = "au-sys" + (bg ? " bg" : ""); delete d.dataset.load; d.style.cssText = ""; d.setAttribute("role", "status"); d.setAttribute("aria-live", "polite"); d.innerHTML = `<div class="p"><div>${html}</div></div>`; return d; };
  const icon = (k, pulse) => `<img class="ic${pulse ? " pulse" : ""}" src="${B5(`system/ui_system_connection_${k}.svg`)}" alt="">`;
  return {
    loading(p) {
      if (!d || !d.dataset.load) { show(`<img class="ill" src="${B5("system/ui_system_loading_illustration_normal.svg")}" alt=""><div class="t">${T("正在准备赛道", "Getting the track ready")}</div><div class="s" data-r="pct"></div><div class="au-load"><i></i></div>`, true); d.dataset.load = "1"; }
      const f = d.querySelector(".au-load i"), pct = d.querySelector('[data-r="pct"]');
      if (p == null) { f.style.width = "0"; pct.textContent = T("正在准备…", "Preparing…"); }
      else { const v = Math.max(0, Math.min(1, p)); f.style.width = (28 + 224 * v).toFixed(0) + "px"; pct.textContent = `${Math.round(v * 100)}%`; }
    },
    reconnecting(why) { show(`${icon("reconnecting", true)}<div class="t">${T("连接断开，正在重新连接…", "Connection lost — reconnecting…")}</div><div class="s">${why || ""}</div>`); },
    failed(onRetry) {
      show(`${icon("failed")}<div class="t">${T("没能连上服务器", "Could not reach the server")}</div><button class="au-primary" style="padding:0 24px;font-size:15px">${T("重试", "Retry")}</button>`);
      d.querySelector("button").onclick = onRetry;
    },
    restored() { show(`${icon("restored")}<div class="t">${T("已重新连上", "Back online")}</div>`); d.style.pointerEvents = "none"; d.style.background = "none"; hideT = setTimeout(() => this.hide(), 1400); },
    hide() { if (d) { d.remove(); d = null; } },
  };
}

/** 11/10 b: iOS layer over the artist skins — less is more. Translucent dark glass (the art navy), the art cream /
 *  cyan / yellow as the only accents, one radius family (12 / 18 / pill), hairline borders, no bouncy or shaking
 *  motion: things fade in (180 ms) and fade out. Messages never look like errors (no red slabs). */
export function installIOS() {
  if (document.getElementById("au-ios")) return;
  const glass = "background:rgba(28,40,52,.72) !important;-webkit-backdrop-filter:blur(18px) saturate(1.4);backdrop-filter:blur(18px) saturate(1.4);border:0.5px solid rgba(255,255,255,.18) !important;box-shadow:0 8px 24px rgba(0,0,0,.18) !important;border-image:none !important";
  const s = document.createElement("style"); s.id = "au-ios";
  s.textContent = `
  body,.au-layer,#pg-hud,#pg-ui,.k-pick,button,select{font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","PingFang SC",system-ui,sans-serif !important}
  .pg-ui-toast,.au-speech{${glass};border-radius:999px !important;border-width:0.5px !important;color:#F4EFDF !important;font-weight:600 !important;font-size:14px !important;padding:9px 16px !important;min-height:0 !important;letter-spacing:0 !important;animation:auFade .18s ease-out !important}
  .au-speech{border-radius:16px !important;font-weight:500 !important}
  .au-pop{${glass};width:auto !important;min-width:0 !important;height:auto !important;margin-left:0 !important;transform:translateX(-50%);padding:6px 14px !important;border-radius:999px !important;color:#F4EFDF !important;font-weight:700 !important;font-size:16px !important;animation:auPopIOS .9s ease-out forwards !important}
  @keyframes auPopIOS{0%{opacity:0}12%{opacity:1}75%{opacity:1}100%{opacity:0}}
  @keyframes auFade{from{opacity:0}to{opacity:1}}
  .au-banner,.au-last{background:none !important;border:0 !important;transform:translateX(-50%) !important;transition:opacity .18s ease-out !important;color:#fff !important;text-shadow:0 2px 12px rgba(0,0,0,.35);font-weight:800 !important;letter-spacing:0 !important}
  .au-banner .sub,.au-banner small{font-weight:600 !important;opacity:.85}
  .au-wrong{${glass};border-radius:999px !important;animation:none !important}
  .au-edge{transition:opacity .25s ease !important}
  .ios-seg{position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:41;display:none;padding:2px;border-radius:9px;${glass};font:600 13px -apple-system,"PingFang SC",system-ui;cursor:pointer}
  .ios-seg span{display:inline-block;min-width:56px;padding:5px 12px;border-radius:7px;color:rgba(244,239,223,.75);text-align:center;transition:background .18s,color .18s}
  .ios-seg span.on{background:#F4EFDF;color:#1F2E3A;box-shadow:0 1px 3px rgba(0,0,0,.2)}
  .ios-seg[disabled]{cursor:default}
  .au-pk-drv i,.au-pk-cup{display:none !important}
  .au-pk-detail .sig{font-weight:500 !important}
  #pg-ui .pg-ui-results{background:rgba(10,18,26,.35) !important}
  #pg-ui .pg-ui-results .subtitle{display:none !important}
  #pg-ui .pg-ui-results .note{opacity:.6 !important;font-size:12px !important}
  `;
  document.head.appendChild(s);
}

/** 11/10 c: ONE icon family for every round button (help, settings, fullscreen, the kart arrows): 2 px rounded
 *  strokes in currentColor on a glass circle — SF Symbols-like. */
const SV = (d, w = 22) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const ICON = {
  help: SV('<path d="M9.2 9.2a2.9 2.9 0 1 1 4.1 2.6c-.8.4-1.3 1-1.3 1.9v.6"/><circle cx="12" cy="17.6" r=".6" fill="currentColor"/>'),
  gear: SV('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>', 20),
  expand: SV('<path d="M15 4h5v5M9 20H4v-5M20 4l-6 6M4 20l6-6"/>', 18),
  shrink: SV('<path d="M14 10h6M14 10V4M10 14H4M10 14v6M14 10l6-6M10 14l-6 6"/>', 18),
  left: SV('<path d="M15 5l-7 7 7 7"/>', 24), right: SV('<path d="M9 5l7 7-7 7"/>', 24),
  close: SV('<path d="M6 6l12 12M18 6L6 18"/>', 16),
};
export function installIconButtons() {
  if (document.getElementById("au-ios-btn")) return;
  const s = document.createElement("style"); s.id = "au-ios-btn";
  s.textContent = `
  .ios-btn{width:40px !important;height:40px !important;padding:0 !important;border-radius:50% !important;display:inline-flex;align-items:center;justify-content:center;color:#F4EFDF !important;cursor:pointer;
    background:rgba(28,40,52,.62) !important;-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);border:0.5px solid rgba(255,255,255,.22) !important;box-shadow:0 4px 14px rgba(0,0,0,.18) !important;background-image:none !important;font-size:0 !important;transition:transform .12s,background .15s}
  .ios-btn:active{transform:scale(.94)} .ios-btn:hover{background:rgba(40,56,72,.72) !important}
  .k-pick.ios-host{background:none !important;border:0 !important;box-shadow:none !important;padding:0 !important;-webkit-backdrop-filter:none;backdrop-filter:none}
  .ios-pick{display:flex;align-items:center;gap:14px}
  .ios-pick .nm{min-width:220px;max-width:62vw;padding:9px 20px;border-radius:999px;text-align:center;background:rgba(28,40,52,.62);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);border:0.5px solid rgba(255,255,255,.22);color:#F4EFDF}
  .ios-pick .nm b{display:block;font-size:17px;font-weight:700} .ios-pick .nm span{display:block;font-size:12px;opacity:.7;margin-top:1px}
  .ios-arr{width:48px;height:48px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;color:#F4EFDF;cursor:pointer;background:rgba(28,40,52,.62);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);border:0.5px solid rgba(255,255,255,.22);box-shadow:0 4px 14px rgba(0,0,0,.18);transition:transform .12s}
  .ios-arr:active{transform:scale(.92)}
  .ios-host .pk-l,.ios-host .pk-r{position:fixed;top:52vh;width:58px;height:58px;z-index:41;transition:left .25s ease,top .25s ease}
  .ios-host .pk-l{left:max(14px,calc(50% - 270px))} .ios-host .pk-r{left:min(calc(100% - 72px),calc(50% + 212px))}
  .ios-host .pk-row{display:flex;align-items:stretch;gap:12px;height:60px}
  .ios-host .pk-row .nm{min-width:220px;max-width:58vw;padding:0 24px;display:flex;flex-direction:column;justify-content:center;box-sizing:border-box;border-radius:18px;text-align:center;background:rgba(28,40,52,.62);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);border:0.5px solid rgba(255,255,255,.22);color:#F4EFDF}
  .ios-host .pk-row .nm b{display:block;font-size:18px;font-weight:800;line-height:1.2} .ios-host .pk-row .nm span{display:block;font-size:12.5px;opacity:.75;margin-top:2px;line-height:1.2}
  .ios-host .pk-go{height:60px !important;min-width:128px;padding:0 28px !important;border-radius:18px !important;font-size:18px !important;white-space:nowrap;align-self:stretch}
  .ios-host .pk-wait{font:600 12.5px system-ui;color:#F4EFDF;opacity:.8;max-width:90px;text-shadow:0 1px 3px rgba(0,0,0,.5)}
  `;
  document.head.appendChild(s);
}

/** 11/10 d: TWO materials, ONE style (the art palette: navy #1F2E3A, cream #F4EFDF, cyan #30D5E0, butter #FFD23F).
 *  • System UI (help, settings, results, share card, lobby, buttons that change the game) = opaque warm PAPER sheets:
 *    cream surface, navy text, 22 px radius, soft drop shadow — calm, readable, "outside" the race.
 *  • In-race HUD (rank, laps, timer, speed, toasts, pops, the commentator) = dark translucent GLASS over the world:
 *    blur, white text, pills — light, never covering the road.
 *  ONE type family for everything (rounded SF on Apple, PingFang / system for CJK), weights 500 / 700 / 800 only. */
export function installDesignSystem() {
  if (document.getElementById("au-ds")) return;
  const s = document.createElement("style"); s.id = "au-ds";
  s.textContent = `
  :root{--f:ui-rounded,"SF Pro Rounded",-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB",system-ui,sans-serif;--navy:#1F2E3A;--cream:#F4EFDF;--paper:#F8F3E7;--cyan:#30D5E0;--butter:#FFD23F;
    --glass:rgba(24,36,48,.62);--hair:rgba(255,255,255,.2)}
  body,body *,#pg-hud,#pg-hud *,#pg-ui,#pg-ui *,.au-layer,.au-layer *,kbd,button,select,input{font-family:var(--f) !important;font-variant-numeric:tabular-nums}
  .k-num,.au-timer .a,.au-speed,.au-lap{font-weight:800 !important;letter-spacing:0 !important}
  /* ---- system: paper sheets ---- */
  .sys-sheet,.au-set,#pg-ui .pg-ui-results .card{background:var(--paper) !important;color:var(--navy) !important;border:1px solid rgba(31,46,58,.08) !important;border-image:none !important;border-radius:22px !important;box-shadow:0 24px 60px rgba(8,16,24,.28),0 2px 6px rgba(8,16,24,.08) !important;-webkit-backdrop-filter:none !important;backdrop-filter:none !important}
  .au-set{padding:14px 18px !important} .au-set .row{font-weight:600 !important;color:var(--navy)} .au-set b,.au-set .k-title{color:var(--navy) !important}
  .au-set .au-dd{background:rgba(31,46,58,.06) !important;border:0 !important;border-image:none !important;border-radius:10px !important;color:var(--navy) !important;padding:6px 10px !important}
  .au-set .au-choice,.au-set button[data-a]{background:rgba(31,46,58,.07) !important;border:0 !important;border-image:none !important;border-radius:12px !important;color:var(--navy) !important;font-weight:700 !important}
  .au-set .au-x{background:rgba(31,46,58,.08) !important;border-radius:50% !important;border-image:none !important;width:30px !important;height:30px !important}
  #pg-ui .pg-ui-results .card,#pg-ui .pg-ui-results .card *{color:var(--navy)}
  #pg-ui .pg-ui-results h1{color:var(--navy) !important;text-shadow:none !important}
  #pg-ui .pg-ui-results .row,#pg-ui .pg-ui-results [class*=row]{background:rgba(31,46,58,.05) !important;border:0 !important;border-image:none !important;border-radius:12px !important;margin:0 !important}
  #pg-ui .pg-ui-results .me,#pg-ui .pg-ui-results [class*=row].me{background:var(--cyan) !important}
  .sys-btn{display:inline-flex;align-items:center;justify-content:center;height:46px;padding:0 26px;border-radius:999px;border:0;font:700 16px var(--f);cursor:pointer;transition:transform .12s}
  .sys-btn:active{transform:scale(.96)} .sys-btn.primary{background:var(--cyan);color:var(--navy);box-shadow:0 6px 16px rgba(48,213,224,.35)} .sys-btn.ghost{background:rgba(31,46,58,.08);color:var(--navy)}
  .au-primary,.au-choice{border-image:none !important;border:0 !important;border-radius:999px !important;height:46px;padding:0 24px !important;font-weight:700 !important}
  .au-primary{background:var(--cyan) !important;color:var(--navy) !important;box-shadow:0 6px 16px rgba(48,213,224,.35) !important}
  .au-choice{background:var(--paper) !important;color:var(--navy) !important;box-shadow:0 6px 16px rgba(8,16,24,.2) !important}
  .sys-veil{position:fixed;inset:0;z-index:1002;background:rgba(10,16,22,.35);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;animation:auFade .18s ease-out;pointer-events:auto}
  .sys-sheet{position:relative;width:min(460px,100%);max-height:calc(100vh - 32px);overflow:auto;padding:22px 22px 20px;box-sizing:border-box}
  .sys-sheet h2{margin:0 40px 4px 0;font-size:22px;font-weight:800;color:var(--navy)} .sys-sheet .sub{margin:0 0 16px;font-size:13px;color:rgba(31,46,58,.6);font-weight:500}
  .sys-sheet .x{position:absolute;right:14px;top:14px;width:32px;height:32px;border-radius:50%;border:0;background:rgba(31,46,58,.08);color:var(--navy);display:flex;align-items:center;justify-content:center;cursor:pointer}
  .sys-sheet dl{display:grid;grid-template-columns:auto 1fr;gap:12px 16px;margin:0 0 20px;align-items:center}
  .sys-sheet dt{font-size:13px;font-weight:700;color:rgba(31,46,58,.55)} .sys-sheet dd{margin:0;font-size:15px;font-weight:500;color:var(--navy);display:flex;flex-wrap:wrap;align-items:center;gap:6px}
  .sys-sheet kbd{display:inline-flex !important;align-items:center;justify-content:center;min-width:28px;height:28px;padding:0 8px;border-radius:8px;background:#fff;border:1px solid rgba(31,46,58,.15) !important;border-image:none !important;box-shadow:0 1px 0 rgba(31,46,58,.15);font:700 13px var(--f);color:var(--navy);margin:0}
  .sys-sheet .dot{display:inline-block;width:10px;height:10px;border-radius:50%}
  .sys-sheet .act{display:flex;justify-content:flex-end}
  /* ---- results sheet (system / paper) ---- */
  .sys-res{position:fixed;inset:0;z-index:990;display:flex;align-items:flex-start;justify-content:center;padding:max(56px,7vh) 16px 96px;box-sizing:border-box;pointer-events:none;background:linear-gradient(rgba(10,16,22,.28),rgba(10,16,22,.1));animation:auFade .25s ease-out}
  .sys-res .sys-sheet{pointer-events:auto;width:min(440px,100%);padding:20px 20px 14px}
  .sys-res .kick{margin:0;font-size:12px;font-weight:700;letter-spacing:.06em;color:rgba(31,46,58,.5)}
  .sys-res h2{margin:2px 0 14px;font-size:24px;font-weight:800;color:var(--navy)}
  .sys-res .podium{display:grid;grid-template-columns:1fr 1.12fr 1fr;gap:8px;align-items:end;margin-bottom:10px}
  .sys-res .pd{position:relative;border-radius:16px;padding:12px 8px 10px;text-align:center;background:rgba(31,46,58,.05);min-width:0}
  .sys-res .pd.p1{padding-top:18px;background:linear-gradient(#fff3c2,#ffe58a)} .sys-res .pd.p2{background:linear-gradient(#f1f4f7,#dfe5ea)} .sys-res .pd.p3{background:linear-gradient(#fbe8d9,#f2cfb2)}
  .sys-res .pd.empty{visibility:hidden}
  .sys-res .pd i{display:inline-flex;width:26px;height:26px;border-radius:50%;align-items:center;justify-content:center;font-style:normal;font-weight:800;font-size:14px;color:#fff;background:var(--navy);margin-bottom:6px}
  .sys-res .pd.p1 i{background:#e0a400;width:30px;height:30px} .sys-res .pd.p2 i{background:#8a99a6} .sys-res .pd.p3 i{background:#c07a43}
  .sys-res .pd b{display:block;font-size:14px;font-weight:700;color:var(--navy);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .sys-res .pd span{display:block;font-size:13px;font-weight:600;color:rgba(31,46,58,.7);margin-top:2px}
  .sys-res em{font-style:normal;font-size:12px;font-weight:800;color:#b07d00}
  .sys-res .pd em{display:block;margin-top:2px}
  .sys-res .pd.me{box-shadow:inset 0 0 0 2px var(--cyan)}
  .sys-res ol{list-style:none;margin:0;padding:0}
  .sys-res li{display:grid;grid-template-columns:22px 12px 1fr auto 34px;gap:10px;align-items:center;height:40px;padding:0 10px;border-radius:12px;font-size:14px;color:var(--navy)}
  .sys-res li+li{border-top:1px solid rgba(31,46,58,.06)} .sys-res li i{font-style:normal;font-weight:800;color:rgba(31,46,58,.45)}
  .sys-res li .dot{width:10px;height:10px;border-radius:50%} .sys-res li b{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis} .sys-res li b small{font-weight:600;color:rgba(31,46,58,.5)}
  .sys-res li .v{font-weight:700} .sys-res li em{text-align:right}
  .sys-res li.me{background:rgba(48,213,224,.18);border-top-color:transparent}
  .sys-res .note{margin:10px 0 0;text-align:center;font-size:12px;font-weight:500;color:rgba(31,46,58,.5)}
  /* ---- phones (portrait): nothing stacks on the timer / speed dial / minimap ---- */
  @media (max-aspect-ratio: 4/5){
    #pg-hud #pg-top{top:calc(env(safe-area-inset-top,0px) + 112px) !important;left:16px !important;transform:none !important;font-size:13px !important;opacity:.85}
    .au-speech,.pg-ui-toast{bottom:auto !important;top:62% !important}
    #pg-touch .au-reset{top:calc(env(safe-area-inset-top,0px) + 250px) !important;right:calc(env(safe-area-inset-right,0px) + 16px) !important;width:48px !important;height:48px !important}
    .au-banner,.au-last{font-size:18px !important;padding:8px 18px !important}
  }
  /* ---- in race: glass ---- */
  .au-banner,.au-last{background:var(--glass) !important;-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);border:0.5px solid var(--hair) !important;border-image:none !important;border-radius:18px !important;
    width:auto !important;min-width:0 !important;max-width:min(560px,88vw);aspect-ratio:auto !important;height:auto !important;padding:10px 24px !important;box-shadow:0 8px 24px rgba(0,0,0,.18) !important;text-shadow:none !important;color:#fff !important;font-size:22px !important;font-weight:800 !important;line-height:1.25 !important;flex-direction:column;gap:2px;box-sizing:border-box}
  .au-banner .sub,.au-banner small,.au-last .sub,.au-last small{display:block;font-size:13px !important;font-weight:600 !important;opacity:.8}
  .au-banner.bad,.au-last{box-shadow:inset 0 0 0 1.5px rgba(255,210,63,.8),0 8px 24px rgba(0,0,0,.18) !important}
  .au-timer,.au-lap{background:var(--glass) !important;border:0.5px solid var(--hair) !important;border-image:none !important;border-radius:16px !important;-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);color:#fff !important}
  `;
  document.head.appendChild(s);
}

/** 11/10 e: ONE button system for the whole game ("pushable" game buttons — the 3D press of a physical key, after
 *  Josh W. Comeau's pushable button / the chunky menu buttons of Fall Guys & Mario Kart): a solid face sitting on a
 *  darker edge; hover lifts it 1 px, press pushes it down onto the edge, focus shows a ring. Variants differ in colour
 *  only: primary (cyan), secondary (paper), quiet (ghost), round icon (glass). Every old art skin state is overridden. */
export function installButtons() {
  if (document.getElementById("au-btns")) return;
  const s = document.createElement("style"); s.id = "au-btns";
  const P = ".au-primary,.k-btn,.sys-btn.primary,#pg-hud #pg-overlay .pg-card button", Q = ".au-choice,.k-btn2:not(.ios-btn),.sys-btn.ghost";
  const st = (sel, x) => sel.split(",").map((q) => q + x).join(",");
  s.textContent = `
  ${P},${Q}{position:relative;display:inline-flex !important;align-items:center;justify-content:center;gap:6px;height:46px !important;min-height:0 !important;padding:0 26px !important;border:0 !important;border-image:none !important;border-radius:999px !important;
    background-image:none !important;font:700 16px var(--f) !important;letter-spacing:0 !important;cursor:pointer;-webkit-tap-highlight-color:transparent;user-select:none;
    transition:transform .12s cubic-bezier(.3,.7,.4,1),box-shadow .12s cubic-bezier(.3,.7,.4,1),filter .15s !important;will-change:transform}
  ${st(P, "::before")},${st(P, "::after")},${st(Q, "::before")},${st(Q, "::after")}{display:none !important;content:none !important}
  ${P}{background-color:var(--cyan) !important;color:var(--navy) !important;box-shadow:0 4px 0 #17a6b0,0 10px 20px rgba(10,30,40,.22) !important}
  ${st(P, ":hover")}{background-color:#45e0ea !important;border-image:none !important;background-image:none !important;transform:translateY(-1px);box-shadow:0 5px 0 #17a6b0,0 12px 24px rgba(10,30,40,.24) !important}
  ${st(P, ":active")}{border-image:none !important;background-image:none !important;transform:translateY(3px);box-shadow:0 1px 0 #17a6b0,0 4px 8px rgba(10,30,40,.18) !important}
  ${Q}{background-color:var(--paper) !important;color:var(--navy) !important;box-shadow:0 4px 0 #d8ccb0,0 10px 20px rgba(10,30,40,.18) !important}
  ${st(Q, ":hover")}{background-color:#fffaf0 !important;border-image:none !important;background-image:none !important;transform:translateY(-1px);box-shadow:0 5px 0 #d8ccb0,0 12px 24px rgba(10,30,40,.2) !important}
  ${st(Q, ":active")}{border-image:none !important;background-image:none !important;transform:translateY(3px);box-shadow:0 1px 0 #d8ccb0,0 4px 8px rgba(10,30,40,.16) !important}
  ${st(P, ":disabled")},${st(Q, ":disabled")}{filter:grayscale(.6) opacity(.6);cursor:default;transform:none}
  ${st(P, ":focus-visible")},${st(Q, ":focus-visible")},.ios-btn:focus-visible,.ios-arr:focus-visible{outline:3px solid rgba(48,213,224,.55);outline-offset:3px}
  .sys-sheet .sys-btn.ghost{box-shadow:none !important;background:rgba(31,46,58,.08) !important} .sys-sheet .sys-btn.ghost:active{transform:scale(.97)}
  .ios-btn:active,.ios-arr:active{transform:scale(.92) !important}
  @media (prefers-reduced-motion: reduce){${P},${Q}{transition:none !important}}
  `;
  document.head.appendChild(s);
}
