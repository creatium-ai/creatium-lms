<#-- Keycloak calls this under every sign-in page. Only our emailed-code add-on sets lmsCodeInstead. -->
<#macro content>
<#if lmsCodeInstead?? && url.loginAction?contains("execution=" + lmsCodeInstead)>
  <form id="lms-code-more" action="${url.loginAction}" method="post">
    <button name="useCode" value="1" id="lms-use-code" type="submit" class="pf-v5-c-button pf-m-link">${msg("emailCodeInstead")}</button>
  </form>
</#if>
</#macro>
