import React from "react";
import {Composition} from "remotion";
import {Main, Props} from "./Main";

const defaults: Props = {
  fps: 30, frames: 300, color: "#3d7bf0", title: "Preview", voice: "", watermark: {text: "", logo: ""},
  scenes: [{text: "Hello", image: "", start: 0, frames: 300}], words: [],
};

// 1080x1920, immer Vollbild 9:16. Länge kommt aus den Props (Sprachdauer).
export const Root: React.FC = () => (
  <Composition id="Main" component={Main} width={1080} height={1920} fps={30} durationInFrames={300}
    defaultProps={defaults}
    calculateMetadata={({props}) => ({durationInFrames: Math.max(30, (props as Props).frames), fps: (props as Props).fps})} />
);
