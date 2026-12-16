/*
 * Load anim.css with this script. routeSearch.start(container?) mounts the route scene.
 * routeSearch.setText(msg, sub) updates the running scene. Use .route-elapsed for elapsed time.
 * routeSearch.stop() removes the scene. playLanding({ color }) resolves after landing or skip.
 * surveyScene.start({ color, stages }) mounts the survey scene. Use .survey-elapsed for elapsed time.
 * surveyScene.setText(msg, sub) updates the running scene. surveyScene.stop() removes it.
 */
(() => {
  const stages = [
    '출발 지점 정찰 중',
    '행성 배치 중',
    '보급품(학습 자료) 탐색 중',
    '항로 최종 점검 중',
  ];
  const routePath = 'M84 234 Q134 248 168 144 T305 92 Q337 101 364 184 T477 224 Q529 203 551 104';
  const planets = [
    [84, 234, 10, 'var(--orange, #ff9f5a)', 7],
    [168, 144, 17, 'var(--plum, #8f80ff)', 17],
    [305, 92, 12, '#7ed9ff', 27],
    [364, 184, 22, 'var(--pink, #f06292)', 39],
    [477, 224, 13, '#a7a0ff', 51],
    [551, 104, 17, 'var(--orange, #ff9f5a)', 64],
  ];
  const ship = `
    <g class="anim-thruster">
      <g class="anim-flame">
        <path d="M39 103H61Q66 114 50 145Q34 114 39 103Z" fill="#ff9f5a"/>
        <path d="M45 104H55Q58 114 50 129Q42 114 45 104Z" fill="#fff0bc"/>
      </g>
    </g>
    <path d="M35 75Q23 85 21 113L39 103H61L79 113Q77 85 65 75Z" fill="#8f80ff"/>
    <path d="M39 98L35 119M61 98L65 119" stroke="#c5baff" stroke-width="4" stroke-linecap="round"/>
    <path d="M50 5Q25 28 30 77L36 104H64L70 77Q75 28 50 5Z" fill="#f0edff"/>
    <path d="M50 5Q74 28 69 78L63 104H50Q62 76 60 48Q59 25 50 5Z" fill="#c5baff"/>
    <path d="M41 97H59L57 108H43Z" fill="#3d356b"/>
    <circle cx="50" cy="52" r="12" fill="#362e68" stroke="#fff" stroke-width="2"/>
    <path d="M44 51Q45 47 50 46" fill="none" stroke="#8fe5ff" stroke-width="2" stroke-linecap="round"/>`;

  let routeScene;
  let stageTimer;
  let landing;

  window.routeSearch = {
    start(container) {
      if (routeScene) return;

      routeScene = document.createElement('div');
      routeScene.className = container ? 'route-scene' : 'route-scene route-fixed';
      routeScene.innerHTML = `
        <div class="route-layout">
          <svg class="route-map" viewBox="0 0 640 320" aria-hidden="true">
            <defs>
              <mask id="route-reveal" maskUnits="userSpaceOnUse" x="0" y="0" width="640" height="320">
                <path class="route-reveal" d="${routePath}" pathLength="1" fill="none" stroke="white" stroke-width="8"/>
              </mask>
            </defs>
            <g class="route-grid" fill="none" stroke="currentColor">
              <circle cx="320" cy="160" r="44"/><circle cx="320" cy="160" r="88"/>
              <circle cx="320" cy="160" r="132"/><circle cx="320" cy="160" r="150" stroke-dasharray="1 6"/>
              <path d="M65 160H575M320 13V307M213 53L427 267M213 267L427 53" stroke-dasharray="3 6"/>
              <path d="M313 160H327M320 153V167"/>
            </g>
            <g class="route-sweep" fill="currentColor">
              <path d="M320 160L190 85A150 150 0 0 1 320 10Z" opacity=".06"/>
              <path d="M320 160L245 30A150 150 0 0 1 320 10Z" opacity=".10"/>
              <path d="M320 160L281 15A150 150 0 0 1 320 10Z" opacity=".16"/>
              <path d="M320 160V10" stroke="currentColor" opacity=".65"/>
            </g>
            <g class="route-trace">
              <path class="route-line" d="${routePath}" mask="url(#route-reveal)" fill="none" stroke="currentColor"
                stroke-width="2.5" stroke-dasharray="5 8" stroke-linecap="round"/>
              ${planets.map(([x, y, radius, color, pop]) => `
                <g transform="translate(${x} ${y})" color="${color}">
                  <g class="route-planet" style="--route-pop:${pop}%">
                    <circle r="${radius + 5}" fill="none" stroke="currentColor" stroke-opacity=".45"/>
                    <circle r="${radius}" fill="currentColor"/>
                    <ellipse cx="${-radius * .26}" cy="${-radius * .32}" rx="${radius * .53}" ry="${radius * .35}"
                      transform="rotate(-28)" fill="#fff" opacity=".25"/>
                    <path d="M${-radius} 0A${radius} ${radius} 0 0 0 ${radius} 0Q0 ${radius * 1.1} ${-radius} 0Z"
                      fill="#090a1f" opacity=".28"/>
                  </g>
                </g>`).join('')}
              <g class="route-ship">
                <animateMotion path="${routePath}" dur="10s" repeatCount="indefinite" rotate="auto"
                  calcMode="linear" keyTimes="0;.10;.78;1" keyPoints="0;0;1;1"/>
                <g transform="rotate(90) scale(.23) translate(-50 -54)">${ship}</g>
              </g>
            </g>
          </svg>
          <div class="route-stage" role="status">${stages[0]}</div>
          <div class="route-msg"></div>
          <div class="route-sub"></div>
          <div class="route-elapsed"></div>
        </div>`;
      (container || document.body).append(routeScene);

      const stage = routeScene.querySelector('.route-stage');
      let index = 0;
      stageTimer = window.setInterval(() => {
        index = Math.min(index + 1, stages.length - 1); // 마지막 단계에서 멈춘다(처음으로 돌아가지 않게)
        stage.textContent = stages[index];
      }, 20_000);
    },

    stop() {
      if (!routeScene) return;
      window.clearInterval(stageTimer);
      routeScene.remove();
      routeScene = undefined;
      stageTimer = undefined;
    },

    setText(msg, sub) {
      if (!routeScene) return;
      routeScene.querySelector('.route-msg').textContent = msg ?? '';
      routeScene.querySelector('.route-sub').textContent = sub ?? '';
    },
  };

  const surveyStages = [
    '행성 자료 수집 중',
    '탐사 기록 작성 중',
    '기록 검토·보완 중',
  ];
  let surveyScene;
  let surveyTimer;

  window.surveyScene = {
    start({ color, stages = surveyStages } = {}) {
      if (surveyScene) return;

      surveyScene = document.createElement('div');
      surveyScene.className = 'survey-scene';
      if (/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(color ?? '')) {
        surveyScene.style.setProperty('--survey-planet', color);
      }
      surveyScene.innerHTML = `
        <div class="survey-layout">
          <svg class="survey-map" viewBox="0 0 640 320" aria-hidden="true">
            <defs>
              <radialGradient id="survey-surface" cx="34%" cy="27%" r="73%">
                <stop class="survey-surface-light"/>
                <stop class="survey-surface-mid" offset=".52"/>
                <stop class="survey-surface-dark" offset="1"/>
              </radialGradient>
              <linearGradient id="survey-beam" x2="0%" y2="100%">
                <stop stop-color="currentColor" stop-opacity=".1"/>
                <stop offset="1" stop-color="currentColor" stop-opacity=".48"/>
              </linearGradient>
            </defs>
            <g class="survey-orbit" fill="none" stroke="currentColor">
              <circle cx="222" cy="191" r="116" stroke-dasharray="1 6"/>
              <ellipse cx="222" cy="191" rx="141" ry="55" transform="rotate(-24 222 191)" stroke-dasharray="3 7"/>
            </g>
            <circle class="survey-world" cx="222" cy="191" r="101" fill="url(#survey-surface)" stroke="currentColor"/>
            <g class="survey-craters" fill="var(--bg, #090a1f)" fill-opacity=".2" stroke="white" stroke-opacity=".18">
              <ellipse cx="174" cy="171" rx="23" ry="12" transform="rotate(-28 174 171)"/>
              <ellipse cx="244" cy="208" rx="31" ry="13" transform="rotate(-18 244 208)"/>
              <ellipse cx="189" cy="243" rx="16" ry="8" transform="rotate(19 189 243)"/>
              <ellipse cx="272" cy="138" rx="11" ry="5" transform="rotate(32 272 138)"/>
            </g>
            <g class="survey-probe">
              <g class="survey-scan" color="var(--plum-ink, #b3a8ff)">
                <path d="M213 75L185 152Q213 164 241 152Z" fill="url(#survey-beam)"/>
                <ellipse cx="213" cy="152" rx="28" ry="7" fill="none" stroke="currentColor" opacity=".72"/>
              </g>
              <path d="M196 61h34m-17 -7v-8" stroke="var(--ink, #ecebff)" stroke-width="2"/>
              <circle cx="213" cy="45" r="2.5" fill="var(--orange, #ff9f5a)"/>
              <path d="M183 55h15v12h-15zm45 0h15v12h-15z" fill="var(--plum, #8f80ff)"/>
              <rect x="201" y="53" width="24" height="22" rx="6" fill="var(--ink, #ecebff)"/>
              <circle cx="213" cy="65" r="5" fill="var(--bg, #090a1f)"/>
              <circle cx="213" cy="65" r="2.5" fill="var(--pink, #f06292)"/>
            </g>
            <path d="M268 153Q335 76 411 117" fill="none" stroke="var(--plum-ink, #b3a8ff)" stroke-opacity=".4" stroke-dasharray="2 7"/>
            <circle cx="268" cy="153" r="3" fill="var(--orange, #ff9f5a)"/>
            <rect x="411" y="47" width="154" height="154" rx="13" fill="#16183a" stroke="var(--plum, #8f80ff)" stroke-opacity=".65"/>
            <path d="M431 47V201M432 94H565" fill="none" stroke="var(--plum, #8f80ff)" stroke-opacity=".32"/>
            <circle cx="411" cy="117" r="4" fill="var(--plum-ink, #b3a8ff)"/>
            <text x="446" y="79" fill="currentColor" class="survey-title">탐사 기록</text>
            <g fill="none" stroke="var(--plum-ink, #b3a8ff)" stroke-width="3" stroke-linecap="round">
              <path class="survey-entry" style="--survey-write:20%" d="M446 117h20m8 0h58"/>
              <path class="survey-entry" style="--survey-write:40%" d="M446 136h53m8 0h32"/>
              <path class="survey-entry" style="--survey-write:60%" d="M446 155h34m8 0h49"/>
              <path class="survey-entry" style="--survey-write:80%" d="M446 174h70"/>
            </g>
            <circle class="survey-sample" cx="268" cy="153" r="4" fill="var(--orange, #ff9f5a)"/>
            <g class="survey-sample" style="--survey-delay:2s" fill="var(--bg, #090a1f)" stroke="var(--pink, #f06292)">
              <rect x="261" y="147" width="14" height="12" rx="2"/>
              <path d="M263 156l3 -4 2 2 2 -3 3 5" fill="none"/>
            </g>
            <circle class="survey-sample" style="--survey-delay:4s" cx="268" cy="153" r="4" fill="var(--orange, #ff9f5a)"/>
            <rect class="survey-sample" style="--survey-delay:6s" x="262" y="147" width="12" height="12" rx="2" fill="var(--bg, #090a1f)" stroke="var(--pink, #f06292)"/>
          </svg>
          <div class="survey-stage" role="status">${stages[0]}</div>
          <div class="survey-msg"></div>
          <div class="survey-sub"></div>
          <div class="survey-elapsed"></div>
        </div>`;
      document.body.append(surveyScene);

      const stage = surveyScene.querySelector('.survey-stage');
      let index = 0;
      surveyTimer = window.setInterval(() => {
        index = Math.min(index + 1, stages.length - 1);
        stage.textContent = stages[index];
      }, 15_000);
    },

    setText(msg, sub) {
      if (!surveyScene) return;
      surveyScene.querySelector('.survey-msg').textContent = msg ?? '';
      surveyScene.querySelector('.survey-sub').textContent = sub ?? '';
    },

    stop() {
      if (!surveyScene) return;
      window.clearInterval(surveyTimer);
      surveyScene.remove();
      surveyScene = undefined;
      surveyTimer = undefined;
    },
  };

  window.playLanding = ({ color } = {}) => {
    if (landing) return landing;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return Promise.resolve();

    const overlay = document.createElement('div');
    overlay.className = 'anim-landing';
    if (/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(color ?? '')) {
      overlay.style.setProperty('--anim-planet', color);
    }
    overlay.innerHTML = `
      <div class="anim-landing-scene" aria-hidden="true">
        <svg class="anim-horizon" viewBox="0 0 1000 320" preserveAspectRatio="none">
          <defs>
            <linearGradient id="anim-surface" x2="0%" y2="100%">
              <stop class="anim-surface-light"/>
              <stop class="anim-surface-mid" offset=".35"/>
              <stop class="anim-surface-dark" offset="1"/>
            </linearGradient>
          </defs>
          <path d="M0 94Q500 -94 1000 94V320H0Z" fill="url(#anim-surface)"/>
          <path class="anim-rim" d="M0 94Q500 -94 1000 94" fill="none" stroke-width="2" vector-effect="non-scaling-stroke"/>
          <g class="anim-craters" stroke-width="2">
            <ellipse cx="185" cy="113" rx="61" ry="12"/>
            <ellipse cx="302" cy="183" rx="42" ry="11"/>
            <ellipse cx="722" cy="108" rx="55" ry="10"/>
            <ellipse cx="840" cy="203" rx="79" ry="18"/>
            <ellipse cx="93" cy="239" rx="89" ry="21"/>
            <ellipse cx="625" cy="246" rx="27" ry="6"/>
          </g>
        </svg>
        <svg class="anim-landing-ship" viewBox="0 0 100 120">${ship}</svg>
        <svg class="anim-dust" viewBox="0 0 220 50">
          <ellipse cx="110" cy="35" rx="98" ry="11" opacity=".28"/>
          <ellipse cx="51" cy="31" rx="28" ry="9" opacity=".71"/>
          <ellipse cx="83" cy="40" rx="25" ry="7" opacity=".56"/>
          <ellipse cx="145" cy="37" rx="37" ry="10" opacity=".65"/>
          <ellipse cx="182" cy="24" rx="15" ry="5" opacity=".55"/>
        </svg>
      </div>
      <div class="anim-landing-message" role="status">🛬 착륙 완료</div>`;

    landing = new Promise((resolve) => {
      const finish = () => {
        window.clearTimeout(fallback);
        window.removeEventListener('keydown', skipOnEscape, true);
        overlay.removeEventListener('animationend', finishOnFade);
        overlay.removeEventListener('click', finish);
        overlay.remove();
        landing = undefined;
        resolve();
      };
      const skipOnEscape = (event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        finish();
      };
      const finishOnFade = (event) => {
        if (event.target === overlay && event.animationName === 'anim-landing-fade') finish();
      };

      const fallback = window.setTimeout(finish, 2_750);
      overlay.addEventListener('animationend', finishOnFade);
      overlay.addEventListener('click', finish);
      window.addEventListener('keydown', skipOnEscape, true);
      document.body.append(overlay);
    });

    return landing;
  };
})();
