<#-- Keycloak calls this under every sign-in page. Only our emailed-code add-on sets lmsCodeInstead. -->
<#macro content>
<#-- For company-look.js: where the LMS is, and the name it puts the company's own in place of. -->
<#if (properties.lmsIcon)?has_content>
  <div id="lms-icon" hidden data-icon="${properties.lmsIcon}" data-url="${properties.lmsWebUrl!}"></div>
</#if>
<#if ((client.clientId)!"") == "lms-web" && (client.baseUrl)?has_content>
  <div id="lms-web" hidden data-url="${client.baseUrl}" data-name="${realm.displayName!}"></div>
</#if>
<#if lmsCodeInstead?? && url.loginAction?contains("execution=" + lmsCodeInstead)>
  <form id="lms-code-more" action="${url.loginAction}" method="post">
    <button name="useCode" value="1" id="lms-use-code" type="submit" class="pf-v5-c-button pf-m-link">${msg("emailCodeInstead")}</button>
  </form>
</#if>
</#macro>
