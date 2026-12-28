// @ts-check
// Shared by the desktop rail, the initial HTML and rendered workspace sections.
// Values are static drawing instructions; no labels or profile data enter the SVG.
export const marks = {
  overview: {tone:'blue', paths:{
    base:'M4 10v9q0 2 2 2h4v-7h4v7h4q2 0 2-2v-9',
    detail:'M2 11 10.7 3.5q1.3-1 2.6 0L22 11'
  }},
  assistant: {tone:'theme', paths:{
    base:'M21 11c0 5-4 8.5-9 8.5q-2 0-3.8-.7L3 21l1.6-5A8.4 8.4 0 0 1 3 11a9 8.5 0 0 1 18 0Z',
    spark:'M12 6q.8 4 5 5-4.2 1-5 5-1-4-5-5 4-1 5-5Z'
  }},
  opportunities: {tone:'blue', paths:{
    base:'M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19Z',
    needle:'M17.2 6.8 14 14l-7.2 3.2L10 10Z'
  }},
  materials: {tone:'amber', paths:{
    base:'M8 3Q5 3 5 5V19Q5 21 8 21Q14 21 19 21V3Q14 3 8 3Z',
    spine:'M8 3V18',
    edge:'M5 19Q5 17.5 8 17.5H19',
    ribbon:'M12 3v7l2-1.5 2 1.5V3',
    page:'M12 7Q16 3 20 4V17Q16 16 12 21Z'
  }},
  follow: {tone:'green', paths:{
    post:'M5 22V3',
    flag:'M5 5C11-1 14 9 21 4V15C14 20 11 10 5 16Z'
  }},
  tools: {tone:'amber', paths:{base:'M14 2 4 14h7l-1 8L21 9h-8Z'}},
  mail: {tone:'blue', paths:{
    base:'M2 8Q2 6 4 6H20Q22 6 22 8V18Q22 20 20 20H4Q2 20 2 18Z',
    flap:'M2.5 7 11 13Q12 14 13 13L21.5 7'
  }},
  events: {tone:'green', paths:{
    base:'M4 5H20Q21 5 21 6V19Q21 21 19 21H5Q3 21 3 19V6Q3 5 4 5Z',
    detail:'M3 10h18M8 3v4m8-4v4',
    tick:'M8.8 15.4l2.2 2.1 4.5-4.4'
  }},
  jobs: {tone:'blue', paths:{
    base:'M5 7h14q2 0 2 2v9q0 2-2 2H5q-2 0-2-2V9q0-2 2-2Z',
    handle:'M8 7V5q0-2 2-2h4q2 0 2 2v2',
    detail:'M3 11.5q9 4 18 0M12 13.5v2'
  }},
  distribution: {tone:'theme', paths:{
    base:'M4 20V11h4v9ZM10 20V4h4v16Zm6 0V8h4v12Z'
  }},
  verify: {tone:'amber', paths:{
    base:'M10 3a7 7 0 1 0 0 14 7 7 0 1 0 0-14Z',
    detail:'M15 15l6 6M10 6.7v3.9m0 2.6v.1'
  }},
  foundation: {tone:'green', paths:{
    base:'M12 2 21 6v5q0 7-9 11Q3 18 3 11V6Z',
    detail:'M8 11.5l3 3 5-5.5'
  }},
  notes: {tone:'blue', paths:{
    base:'M5 3h14q2 0 2 2v9l-7 7H5q-2 0-2-2V5q0-2 2-2Z',
    detail:'M7 8h10M7 12h5m2 9v-5q0-2 2-2h5'
  }},
  skills: {tone:'green', paths:{
    base:'M3 4h7v7H3ZM3 15h7v6H3ZM14 15h7v6h-7Z',
    spark:'M18 2q.7 4 4.5 5Q19 8 18 12q-1-4-4.5-5Q17 6 18 2Z'
  }},
  certificates: {tone:'amber', paths:{
    base:'M12 2a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z',
    detail:'M8 15 6 22l6-3 6 3-2-7',
    tick:'M9 9l2 2 4-4'
  }},
  directions:{tone:'blue',paths:{
    post:'M12 2v20',
    east:'M4 5h13l3 3-3 3H4Z',west:'M20 14H7l-3 3 3 3h13Z'
  }},
  pool:{tone:'blue',paths:{
    base:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3z',
    tile:'M14 14h7v7h-7z'
  }},
  sources:{tone:'green',paths:{
    base:'M4 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
    band:'M5 11a8 8 0 0 1 8 8',wave:'M5 5a14 14 0 0 1 14 14'
  }},
  profile:{tone:'blue',paths:{
    base:'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',
    shoulders:'M4 21v-2a8 6 0 0 1 16 0v2'
  }},
  pencil:{tone:'amber',paths:{
    pen:'M3 21l1-5L17 3l4 4L8 20ZM14 6l4 4',line:'M12 21h9'
  }},
  resumes:{tone:'amber',paths:{
    base:'M5 3h11l4 4v14H5Z',detail:'M15 3v6h5',lines:'M9 12h7M9 16h5'
  }},
  archive:{tone:'amber',paths:{
    base:'M4 9v12h16V9M9 13h6',lid:'M2 4h20v5H2Z'
  }},
  automation:{tone:'green',paths:{
    base:'M3 4h6v6H3zM15 14h6v6h-6z',link:'M9 7h8v4m-3-3 3 3 3-3M15 17H7v-4'
  }},
  analysis:{tone:'blue',paths:{
    base:'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z',
    detail:'M15 15l6 6',bars:'M7 11v1M10 8v4M13 10v2'
  }},
  ai:{tone:'theme',paths:{
    chip:'M7 7h10v10H7ZM3 9h4M3 15h4M17 9h4M17 15h4M9 3v4M15 3v4M9 17v4M15 17v4',
    core:'M10 10h4v4h-4Z'
  }},
  settings:{tone:'theme',paths:{
    slider:'M3 6h4m5 0h9M7 6a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0',
    middle:'M3 12h10m5 0h3M13 12a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0',
    bottom:'M3 18h3m5 0h10M6 18a2.5 2.5 0 1 0 5 0 2.5 2.5 0 0 0-5 0'
  }},
  history:{tone:'blue',paths:{
    base:'M3 11a9 9 0 1 1 2 7',detail:'M2 6l1 5 5-1',hand:'M12 7v5l3 2'
  }}
};
