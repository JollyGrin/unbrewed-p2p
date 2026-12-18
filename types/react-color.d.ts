// react-color@2.19.3 ships no types. Minimal ambient declaration for the one
// component we use (CirclePicker), following the dice-box pattern. Kept to the
// props we pass so a bad prop still fails at the use site's own annotations.
declare module "react-color" {
  import type { ComponentClass } from "react";

  export interface CirclePickerProps {
    color?: string;
    /** The picker hands back the chosen color; we read `hex`. */
    onChangeComplete?: (color: { hex: string }) => void;
    [key: string]: unknown; // width, circleSize, etc. pass through untouched
  }

  export const CirclePicker: ComponentClass<CirclePickerProps>;
}
