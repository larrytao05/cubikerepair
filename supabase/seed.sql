begin;

insert into public.guides (
  id, slug, title, summary, introduction, difficulty, status,
  compatibility_title, compatibility_text, compatibility_example,
  compatibility_image_path, compatibility_image_alt, compatibility_image_caption,
  pre_ride_checks, help_text, help_url, help_link_label, source_url, source_label
) values (
  'ed1b477a-63b6-4f86-833b-63ce37da5d01', 'fix-a-flat-tire', 'Fix a flat tire',
  'Replace a punctured inner tube',
  'Swap a punctured inner tube for a new one. Use this guide for tires with inner tubes.',
  'beginner', 'published', 'Match your tube',
  'Read the size printed on the tire sidewall. Buy a tube that fits that diameter and width. Match the old valve’s type and length.',
  'A 700 × 32 mm tire fits a tube marked 700 × 28–35 mm, with the right valve.',
  '/images/guides/valves.svg',
  'Presta has a narrow stem and a small threaded tip. Schrader has a wider stem with a recessed pin.',
  'Compare the valve on your old tube',
  array['The tire sits evenly and holds air', 'The wheel is centered, secure, and spins freely', 'Both brakes work when tested off the bike'],
  'If you’re unsure the wheel or brake is secure, stop and have a bike shop check it before riding.',
  'https://www.bikewalktompkins.org/bike-shops', 'Find Ithaca bike shops',
  'https://www.parktool.com/en-us/blog/repair-help/tire-and-tube-removal-and-installation', 'Repair reference from Park Tool'
)
on conflict (id) do update set
  slug = excluded.slug, title = excluded.title, summary = excluded.summary,
  introduction = excluded.introduction, difficulty = excluded.difficulty, status = excluded.status,
  compatibility_title = excluded.compatibility_title, compatibility_text = excluded.compatibility_text,
  compatibility_example = excluded.compatibility_example, compatibility_image_path = excluded.compatibility_image_path,
  compatibility_image_alt = excluded.compatibility_image_alt, compatibility_image_caption = excluded.compatibility_image_caption,
  pre_ride_checks = excluded.pre_ride_checks, help_text = excluded.help_text, help_url = excluded.help_url,
  help_link_label = excluded.help_link_label, source_url = excluded.source_url, source_label = excluded.source_label;

delete from public.guide_supplies where guide_id = 'ed1b477a-63b6-4f86-833b-63ce37da5d01';
delete from public.guide_steps where guide_id = 'ed1b477a-63b6-4f86-833b-63ce37da5d01';

insert into public.guide_supplies (guide_id, position, kind, name) values
  ('ed1b477a-63b6-4f86-833b-63ce37da5d01', 1, 'part', 'Replacement inner tube'),
  ('ed1b477a-63b6-4f86-833b-63ce37da5d01', 2, 'tool', 'Plastic tire levers'),
  ('ed1b477a-63b6-4f86-833b-63ce37da5d01', 3, 'tool', 'Pump that fits your valve'),
  ('ed1b477a-63b6-4f86-833b-63ce37da5d01', 4, 'tool', 'Axle tool, if your bike requires one');

insert into public.guide_steps (guide_id, position, title, body, reference_url, reference_label) values
  ('ed1b477a-63b6-4f86-833b-63ce37da5d01', 1, 'Take the wheel off',
   'Follow the instructions for your axle and brake type. If you have hydraulic disc brakes, keep your hands off the brake lever while the wheel is out.',
   'https://www.parktool.com/en-us/blog/repair-help/wheel-removal-and-installation', 'See Park Tool’s wheel removal guide'),
  ('ed1b477a-63b6-4f86-833b-63ce37da5d01', 2, 'Pull out the old tube',
   'Let all the air out and remove the valve’s retaining nut if it has one. Push the tire edges toward the middle of the rim. Use a plastic lever to lift one edge over the rim, then pull the tube out.', null, null),
  ('ed1b477a-63b6-4f86-833b-63ce37da5d01', 3, 'Find what caused the flat',
   'Check the tire for glass, thorns, or cuts. Remove any debris and check that the rim tape still covers the spoke holes. Get local help if you find a damaged tire, rim, or rim tape.', null, null),
  ('ed1b477a-63b6-4f86-833b-63ce37da5d01', 4, 'Fit the new tube',
   'Add just enough air for the tube to hold its shape. Put the valve through the rim first, then tuck the tube inside the tire. Use your thumbs to push the tire edge back over the rim. Check both sides for any tube caught under the tire edge.', null, null),
  ('ed1b477a-63b6-4f86-833b-63ce37da5d01', 5, 'Inflate and reinstall',
   'Add a little air and check that the tire sits evenly on both sides of the rim. Then inflate to a pressure within the limits for your tire and rim. Reinstall and secure the wheel according to the bike or axle manufacturer’s instructions. Reconnect the brake if you released it.', null, null);

commit;
