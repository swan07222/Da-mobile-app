import { Path, Svg } from 'react-native-svg';
import { c } from '../../theme';

/** Isometric detail for the profile and account screens */
export const CubeDrawing = () => (
  <Svg width="100%" height="100%" viewBox="0 0 152 120" fill="none">
    <Path
      d="M0 79 135 1M18 91 151 14M37 102 152 36M56 113 152 58M80 120 152 79M20 51 138 119M38 40 152 106M56 29 152 84M74 18 152 63M92 7 152 41"
      stroke={c.line}
    />
    <Path
      d="m45 58 35-20 35 20v40l-35 20-35-20zM45 58l35 20 35-20M80 78v40"
      stroke={c.lineStrong}
      strokeDasharray="3 3"
    />
    <Path d="m45 38 35-20 35 20v40L80 98 45 78z" fill={c.workSoft} />
    <Path d="m45 38 35 20v40L45 78z" fill={c.workLine} />
    <Path d="m80 58 35-20v40L80 98z" fill={c.lineStrong} />
    <Path
      d="m45 38 35-20 35 20v40L80 98 45 78zM45 38l35 20 35-20M80 58v40M62.5 28l35 20v40M97.5 28l-35 20v40M45 58l35 20 35-20"
      stroke={c.ink}
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
  </Svg>
);
