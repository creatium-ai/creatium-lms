<#if learnerView!false>
  <link rel="stylesheet" href="${url.resourcesPath}/learner/learner.css?v=4f84d095">
  <#if properties.learnerLogo?has_content>
    <script src="${url.resourcesPath}/learner/brand.js?v=f35a3317"
            data-logo="${properties.learnerLogo}" data-web="${properties.learnerWebUrl!}"></script>
  </#if>
</#if>
