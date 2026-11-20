import { MAX_CEILING_HEIGHT, MIN_CEILING_HEIGHT } from '@rp/geometry';
import { formatLength } from '@rp/units';

const CEILING_RANGE = `${formatLength(MIN_CEILING_HEIGHT)} to ${formatLength(MAX_CEILING_HEIGHT)}`;

/** Plain-language explanations shown by the info icons next to property labels. */
export const HINTS = {
  'wall-length':
    "How long the wall is along its room-side face, like measuring with a tape; changing it moves the wall's far end.",
  'wall-length-centre':
    "How long the wall is along its centre line, from corner to corner; changing it moves the wall's far end.",
  'wall-thickness':
    'How thick the wall is; it grows or shrinks equally on both sides of the drawn line, so the room-side face moves too.',
  'wall-offset':
    'Slides the whole wall sideways by this distance (right or down on the plan if positive) and resizes the rooms on either side.',
  'wall-face-left':
    'The side on your left as you walk along the wall from its start point to its end point.',
  'wall-face-right':
    'The side on your right as you walk along the wall from its start point to its end point.',
  'wall-skirting':
    'Adds a baseboard strip along the floor on this side, shown only where a room is on that side; the number is its height.',
  'wall-crown':
    'Adds trim where this side of the wall meets the ceiling, shown only where a room is on that side; the number is its height.',
  'wall-trim-height':
    'How tall the strip is: up from the floor for skirting, down from the ceiling for crown moulding.',
  'wall-trim-depth': 'How far the strip sticks out from the wall face, into the room.',

  'opening-type': 'Whether this is a door or a window, and how it opens or slides.',
  'opening-width': 'How wide the opening is along the wall; it has to fit inside the wall.',
  'opening-height': 'How tall the opening is, from its bottom edge to its top edge.',
  'opening-sill':
    'How far the bottom edge of the opening is above the floor, which is 0 for most doors.',
  'opening-gap-start':
    "The space between the opening's frame and the inner face of the nearest crossing wall on its wall-start side, or the wall's end; changing it moves the opening and keeps its width.",
  'opening-gap-end':
    "The space between the opening's frame and the inner face of the nearest crossing wall on its wall-end side, or the wall's end; changing it moves the opening and keeps its width.",
  'opening-frame-width': 'How wide the visible frame is around the opening.',
  'opening-frame-depth':
    "How far the frame reaches through the wall; in 3D it stops at the wall's thickness however deep it is set.",
  'opening-opens':
    'Which side of the wall a swing door, double door or casement window opens towards.',
  'opening-hinge':
    "Whether the hinge is on the end of the door or window nearer the wall's start (Left) or its end (Right).",
  'opening-active-leaf':
    'Which leaf of a double door opens first; it is the wider one, or the same width at 50%.',
  'opening-leaf-split':
    "The active leaf's share of the double door's width, from 50% (two equal leaves) to 80%.",
  'opening-opacity':
    'How much the glass blocks, from 0% (clear) to 100% (solid); it dims the daylight, and from 50% it also blocks the sun and the moon.',
  'opening-panels': 'How many sliding panels there are, from 2 to 4.',
  'opening-fixed-panel':
    'Which end panel stays put while the others slide over it, or None if every panel slides.',

  'room-name': 'The name shown for this room in the wall panel, for example "Length in Kitchen".',
  'room-ceiling-height': `The flat height that covers most of this room's ceiling, from ${CEILING_RANGE}; changing it leaves steps of other heights alone.`,
  'room-ceiling-sections':
    'Lists the ceiling sections that overlap this room, so you can edit each height or draw a new step inside the room.',
  'room-design':
    'Each room can hold several designs with their own furniture, lamps, floor and wall colours; the walls, windows and ceilings are shared.',
  'room-design-name': 'The name of the design shown, for example "Design B".',
  'room-compare':
    'Draws another design of this room over the one shown, see-through, in the plan and the 3D view; it is not saved.',
  'room-compare-opacity':
    'How solid the compared design looks, from 0 (invisible) to 100 percent (fully solid).',
  'room-size':
    'Measured between the room-side faces of the walls, so it changes when you edit the walls; it cannot be typed here.',

  'ceiling-height': `How high this ceiling section is above the floor, from ${CEILING_RANGE}.`,
  'ceiling-new-height': `The height given to each new ceiling section you draw, from ${CEILING_RANGE}.`,

  'object-width':
    'The overall left-to-right size of the object; its parts follow their resize rules.',
  'object-depth':
    'The overall front-to-back size of the object; its parts follow their resize rules.',
  'object-height':
    'The overall bottom-to-top size of the object; its parts follow their resize rules.',
  'object-x':
    "Where the centre of the object's footprint sits across the plan, from left to right.",
  'object-z':
    "Where the centre of the object's footprint sits on the plan from top to bottom, with larger numbers further down.",
  'object-elevation':
    'How high the 0 point of the object, the bottom centre of its footprint, sits above the floor.',
  'object-swivel': 'Turns the object around its vertical axis, in degrees.',
  'object-tilt':
    'Leans the object from front to back, from -90 to 90 degrees, about its bottom centre.',
  'object-pivot':
    'Leans the object from side to side, from -90 to 90 degrees, about its bottom centre.',
  'object-clearance':
    'Space to keep empty in front of the object, flagged on the plan when something enters it and Clearance zones is on.',
  'object-locked': 'Stops the object from being moved, resized, rotated, mirrored or deleted.',
  'object-hidden':
    'Hides the object in the plan and the 3D view, and it no longer counts for collision warnings.',
  'object-plan-export':
    'Marks the object for the plan export, which is not available yet, so this has no effect for now.',

  'part-width': "The part's left-to-right size.",
  'part-depth': "The part's front-to-back size.",
  'part-height': "The part's bottom-to-top size.",
  'part-l-vertical-arm':
    "The thickness, left to right, of the L's arm that runs up and down on the plan.",
  'part-l-horizontal-arm':
    "The thickness, front to back, of the L's arm that runs left to right on the plan.",
  'part-position-x':
    "How far the part's centre is to the right (or left if negative) of the object's centre.",
  'part-position-y': "How high the part's centre is above the bottom of the object.",
  'part-position-z':
    "How far the part's centre is towards the front (or back if negative) of the object's centre.",
  'resize-rules':
    'Decides whether this part stretches or keeps its own size when the object is resized.',
  'resize-x':
    "Left to right: a part set to Keep size stays as wide as it is and holds to the object's left side, centre or right side.",
  'resize-y':
    "Bottom to top: a part set to Keep size stays as tall as it is and holds to the object's bottom, centre or top.",
  'resize-z':
    "Back to front: a part set to Keep size stays as deep as it is and holds to the object's back, centre or front.",

  'glb-width': 'The real left-to-right size of the model, which it is scaled to.',
  'glb-depth': 'The real front-to-back size of the model, which it is scaled to.',
  'glb-height': 'The real bottom-to-top size of the model, which it is scaled to.',
  'glb-keep-ratio':
    'When on, changing one size changes the other two so the model keeps its shape.',

  'library-name':
    "The name the library item is saved under; leave it blank to use the object's name.",
  'library-category': 'The group the library item is filed under, such as furniture.',
  'library-tags':
    'Words to find the item by in the library search, separated by commas, such as kitchen, oak.',
  'library-linked':
    'When on, this object follows changes made to its library item; turn it off to keep it as an independent copy.',

  'multi-align':
    'Lines the selected objects up by their left, middle or right edges (X) or their top, middle or bottom edges on the plan (Z).',

  'light-kind':
    'What sort of lamp this is; it was chosen when the lamp was added and cannot change.',
  'light-on': 'Switches the lamp on or off; an off lamp adds no light to the room.',
  'light-preset':
    'A named colour of light: Warm is orange, Day neutral, Cool day bluish, Moon a pale blue; Custom keeps the temperature you set.',
  'light-kelvin':
    'The colour temperature in kelvin: lower is warmer and more orange, higher is cooler and bluer; moving it sets the colour to Custom.',
  'light-lumens':
    'How much light the lamp gives out, in lumens: a 40 W bulb is about 450, a 60 W about 800 and a 100 W about 1600.',
  'light-beam':
    'How wide the cone of light is, from 10 to 120 degrees; a narrow beam makes a small bright pool.',
  'light-tilt':
    'How far the spotlight leans from straight down, from 0 to 80 degrees, towards the Direction.',
  'light-yaw':
    'Turns the lamp about its vertical axis, in degrees; a wall lamp faces away from its wall and a strip runs along its length.',
  'light-direction':
    'The compass-like turn of the spotlight in degrees: its tilt leans towards this direction, shown by the arrow on the plan.',
  'light-length': 'How long the LED strip is, from 100 mm to 10 m; its brightness grows with it.',
  'light-x': 'Where the lamp is along the plan, measured from the plan origin to the right.',
  'light-z': 'Where the lamp is down the plan, measured from the plan origin.',
  'light-height':
    'How high the lamp sits above the floor; it stays between the floor and the ceiling.',

  quality:
    'How detailed the 3D view is, from 1 (fastest) to 5 (best), kept on this device; it sets resolution and shadows, and drops a level for this visit if the view is slow.',
  'site-city': 'A place to take the latitude and longitude from; choose Custom to type your own.',
  'site-lat': 'Degrees north of the equator, from -90 to 90; it sets how high the sun climbs.',
  'site-lng':
    'Degrees east of Greenwich, from -180 to 180; it sets the site clock, one hour for every 15 degrees.',
  'site-north':
    'How far north lies clockwise from the top of the plan, from 0 to 360 degrees; at 0 north is up the plan and the morning sun is on its right.',
  'env-light':
    'On, only the sun, moon and sky through exterior windows light a room, so one with none is dark; off, every room has a fixed light and the sky controls are idle.',
  'time-of-day':
    'The time on the site clock; drag it to move the sun and moon across the sky (Environment light on).',
  'sky-date':
    'The date on the site clock, which sets how high and how long the sun runs (Environment light on).',
  'sky-mood':
    'How bright the sun and sky are, and the time each sets on the site clock: Day 08:00, Evening 18:00, Night 22:00 (Environment light on).',

  'length-mode':
    'Room face measures a wall between the room-side faces, like a tape; Centre line measures from corner point to corner point.',
  grid: 'The spacing that points snap to when you draw or measure on the plan; Off lets you place them freely.',
  'opening-tool-type':
    'The kind of door or window you will place next; choosing one starts the tool, and the D key keeps the last kind.',
  'rotate-by':
    'How many degrees the rotate buttons and the R key turn the selected objects each time.',
  'helper-surface-snap':
    'While dragging an object, its sides snap flush against nearby walls (key 1).',
  'helper-edge-snap':
    'While dragging an object, its sides snap to the sides of nearby objects (key 2).',
  'helper-align-guides':
    "While dragging an object, shows guide lines and snaps when its edges or centre line up with another object's (key 3).",
  'helper-grid-snap':
    'While dragging an object, rounds its position to the grid snap step when nothing else is snapping it (key 4).',
  'helper-clearance':
    "Shows each object's clearance zone on the plan and flags it when another object overlaps it (key 5).",
  'helper-collision':
    "Warns on the plan when a dragged object would overlap another object, a wall or a door's swing area (key 6).",
  'helper-grid-step': 'The spacing that Grid snap rounds object positions to.',
} as const;

export type HintKey = keyof typeof HINTS;
