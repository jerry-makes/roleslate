// @ts-check
// Approved I-2 prism: shared by the application shell and Windows icon generator.
export const brandSize = 64;
export const brandRadius = 15;
export const brandBackground = '#342f72';
/** @type {[string,[number,number][]][]} */
export const brandFaces = [
 ['#9b8bf7', [[14,44],[32,14],[50,44],[32,53]]],
 ['#fffcf5', [[32,14],[14,44],[24,40],[32,25]]],
 ['#ded6ff', [[14,44],[32,35],[32,53]]],
 ['#f4efff', [[32,14],[43,40],[32,35]]],
 ['#8270de', [[32,35],[50,44],[32,53]]],
 ['#b3a0ff', [[32,14],[50,44],[43,40]]],
 ['#2a245c', [[32,25],[24,40],[32,35]]],
 ['#faf5ff', [[14,44],[32,35],[29,38],[16,45]]]
];
export const brandIcon = '<svg class="brand-prism-icon" viewBox="0 0 '+brandSize+' '+brandSize+'" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">'
 + '<rect width="'+brandSize+'" height="'+brandSize+'" rx="'+brandRadius+'" fill="'+brandBackground+'"/>'
 + brandFaces.map(([fill,points])=>'<polygon fill="'+fill+'" points="'+points.map(p=>p.join(',')).join(' ')+'"/>').join('')
 + '</svg>';
