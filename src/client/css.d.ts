// 构建时把样式文件读成字符串，见 tsdown.config.ts。
declare module '*.css?inline' {
  const text: string;
  export default text;
}
