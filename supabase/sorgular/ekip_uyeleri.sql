-- Atanan kişi listesinde kimler var?
-- Leadler'deki "Atanan kişi" açılır listesi şu sorgunun sonucudur:
--   team_members where is_active = true order by full_name
--
-- team_members.id → auth.users(id) olduğu için bir kişi ancak Auth
-- hesabı açıldıktan sonra listede görünür; hesap açılınca handle_new_user
-- tetikleyicisi team_members satırını kendisi yazar.

select
  t.full_name,
  t.email,
  t.role,
  t.department,
  t.is_active,
  (u.id is not null)                      as auth_hesabi_var,
  (u.last_sign_in_at is not null)         as hic_giris_yapmis,
  t.created_at::date                      as eklendigi_tarih
from team_members t
left join auth.users u on u.id = t.id
order by t.is_active desc, t.full_name;

-- Listede görünenler yalnız is_active = true olanlar:
select count(*) filter (where is_active)      as listede_gorunen,
       count(*) filter (where not is_active)  as pasif_uye,
       count(*)                               as toplam
from team_members;
