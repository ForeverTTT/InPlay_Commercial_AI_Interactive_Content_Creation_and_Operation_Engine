// 创作台 TRY 示例：按场景分类；点击后填入开场，并带入推荐的用途和画风（高级设置里可以再改）。
// 增删示例只改这里。画风要用 ART_PRESETS 里的名字（lib/settings.ts）。
import type { Settings } from "./settings";

export type Example = {
  label: string;
  idea: string;
  purpose: Exclude<Settings["purpose"], "auto">;
  art_style: string;
};

export const EXAMPLE_GROUPS: { name: string; items: Example[] }[] = [
  {
    name: "培训",
    items: [
      { label: "企业合规与商业道德", idea: "跨国银行采购部的新人入职第三周就陷入四面夹击：评审前夜供应商送来贵重礼物和高档晚宴邀约，带你的资深同事说“大家都这么收”，你又发现投标名单里有一家是亲戚开的公司，而客户经理正托你把一份客户名单“顺手”发到他的私人邮箱", purpose: "educate", art_style: "电影感写实插画" },
      { label: "采购与财务合规", idea: "月底关账前 48 小时，刚上岗的应付会计同时被三件事推着走：老板在群里催付一张金额略高于订单的发票，合作多年的供应商突然发邮件要求更换收款账户，另一笔采购被拆成两张刚好低于审批线的单子，而系统还提示这几笔的申请人和审批人是同一个人", purpose: "educate", art_style: "电影感写实插画" },
      { label: "柜面反诈", idea: "一个新入职的银行柜员，第一次独自接待一位情绪激动、坚持要大额转账的老人", purpose: "educate", art_style: "电影感写实插画" },
      { label: "数据合规", idea: "同事请你帮忙把客户名单导出来发到他的私人邮箱，说是领导急着要", purpose: "educate", art_style: "电影感写实插画" },
    ],
  },
  {
    name: "留学",
    items: [
      { label: "租房陷阱", idea: "一个刚到德国的留学生，开学第一周差点遇到租房诈骗，必须在几天内找到真实的住处", purpose: "educate", art_style: "电影感写实插画" },
      { label: "第一次看医生", idea: "在德国发烧到 39 度的留学生，第一次要自己预约家庭医生、搞清楚保险能报什么", purpose: "educate", art_style: "电影感写实插画" },
      { label: "小组作业风波", idea: "交换生发现小组里有人抄袭，离提交只剩一晚，要不要说出来", purpose: "educate", art_style: "日系动画" },
    ],
  },
  {
    name: "文旅",
    items: [
      { label: "老城茶铺", idea: "在泉州老城迷路的游客，跟着一张旧明信片找到了一家百年茶铺", purpose: "promote", art_style: "水彩绘本" },
      { label: "断桥夜雨", idea: "西湖边避雨的游客，遇到一位讲白娘子故事的老船工，故事和眼前的景色渐渐重合", purpose: "promote", art_style: "水彩绘本" },
      { label: "古镇最后一班船", idea: "错过末班船的游客在古镇留宿一夜，被民宿老板带去看只有本地人知道的灯会", purpose: "promote", art_style: "复古胶片摄影" },
    ],
  },
  {
    name: "品牌",
    items: [
      { label: "新品发布夜", idea: "新品发布会前一晚，品牌主理人发现最重要的样品出了问题", purpose: "promote", art_style: "电影感写实插画" },
      { label: "咖啡馆开业周", idea: "街角新开的咖啡馆只剩一周就要交房租，店主决定办一场特别的活动", purpose: "promote", art_style: "日系动画" },
      { label: "城市夜跑", idea: "运动品牌的城市夜跑活动上，一个第一次参加的上班族想要中途放弃", purpose: "promote", art_style: "复古胶片摄影" },
    ],
  },
  {
    name: "生活",
    items: [
      { label: "毕业前的夏天", idea: "毕业前最后一个夏天，你收到一封十年前写给自己的信", purpose: "entertain", art_style: "日系动画" },
      { label: "古宅寻猫", idea: "帮邻居找走失的猫，你走进了一座据说没人住的老宅", purpose: "entertain", art_style: "黑白漫画分镜" },
      { label: "室友的秘密", idea: "合租的室友每天凌晨三点出门，今晚你决定跟上去", purpose: "entertain", art_style: "电影感写实插画" },
    ],
  },
];

/** "全部"模式第 page 批：每类各取一个，按批次轮换 */
export function mixedBatch(page: number): { group: string; example: Example }[] {
  return EXAMPLE_GROUPS.map((g) => ({ group: g.name, example: g.items[page % g.items.length] }));
}
