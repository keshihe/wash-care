// ===== 上线时只改这个文件 =====
// mode: 'demo' = 本地演示（数据存浏览器 localStorage，不联网）
// mode: 'supabase' = 云端正式模式（填好下面两项后切换，见《上线操作手册》）
// 注意：supabaseAnonKey 是公开的 anon key，可以放前端；
//       service_role key 绝对不能写进这里或任何前端文件。
export const CONFIG = {
  mode: 'supabase',
  supabaseUrl: 'https://mwxswnigpclofuebiogc.supabase.co',
  supabaseAnonKey: 'sb_publishable_PJVtyXQlMq04tBI2TiRkVg_eOl3uflw', // publishable key（公开钥匙）
  shopName: '栩刺青 · 南京洗纹身',
  shopAddress: '南京市建邺区江东中路118号德盈大厦',
  shopRoute: '地铁2号线集庆门大街站，出站步行约5分钟（以实际为准）',
  shopPhone: '', // 填店里电话后，「联系店里」按钮可拨号
  demoShopPin: '1234', // 仅演示模式店家入口 PIN，正式模式用邮箱登录
};
