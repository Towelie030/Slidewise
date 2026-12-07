import {makeScene2D, Rect, Txt, Line, Circle} from '@motion-canvas/2d';
import {all, createRef, waitFor, easeOutBack, makeRef, range, chain} from '@motion-canvas/core';
import data from '../data.json';

const PAL = ['#ff5d73', '#ffb347', '#5fd38d', '#4db8ff', '#a78bfa', '#ff8ad8'];
const INK = '#1d1530';

export default makeScene2D(function* (view) {
  const steps: string[] = (data.steps as string[]).slice(0, 5);
  const n = steps.length;
  const title = createRef<Txt>();
  view.add(<Txt ref={title} text={data.title} fontSize={52} fontWeight={800} fill={INK} y={-360} opacity={0} />);
  yield* title().opacity(1, 0.4);
  const boxes: Rect[] = [];
  const gap = 560 / Math.max(1, n - 1);
  const top = -(560 / 2);
  steps.forEach((s, i) => {
    view.add(
      <Rect ref={makeRef(boxes, i)} width={520} height={n > 4 ? 84 : 100} radius={30}
        fill={PAL[i % PAL.length]} stroke={INK} lineWidth={8} scale={0} y={top + gap * i + 40}>
        <Txt text={s} fontSize={46} fontWeight={800} fill={INK} />
      </Rect>,
    );
  });
  for (let i = 0; i < n; i++) {
    yield* boxes[i].scale(1, 0.45, easeOutBack);
    if (i < n - 1) {
      const a = createRef<Line>();
      view.add(<Line ref={a} points={[[0, boxes[i].y() + 52], [0, boxes[i + 1].y() - 52]]} stroke={INK} lineWidth={9} endArrow arrowSize={22} end={0} />);
      yield* a().end(1, 0.3);
    }
  }
  yield* waitFor(1);
});
