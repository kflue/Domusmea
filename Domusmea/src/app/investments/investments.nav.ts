import { NavTopic } from '../layout/nav-topics';

export const investmentsNavTopic: NavTopic = {
  path: '/investments',
  label: 'Investments & reserves',
  icon: 'M2.25 18.75a60.07 60.07 0 0 1 15.797 2.101c.208.082.44.082.648 0A60.07 60.07 0 0 1 18.75 18.75M2.25 18.75V6.75m16.5 12V6.75m-16.5 0A2.25 2.25 0 0 1 4.5 4.5h15a2.25 2.25 0 0 1 2.25 2.25m-19.5 0h19.5m-19.5 0v12m19.5-12v12M6 12h.008v.008H6V12Zm12 0h.008v.008H18V12Z',
  permission: 'items:read',
  group: 'capex',
};
