/** Le mode test sert les mêmes pages sous /admin/, à côté du jeu public. */
export const TEST = location.pathname.startsWith('/admin/');
export const ROOT = TEST ? '/admin/' : '/';
